import logging
import re
import time
from collections.abc import Callable, Iterator
from typing import Any, Protocol, cast

from fastembed import SparseTextEmbedding
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from qdrant_client import models as qdrant_models

logger = logging.getLogger(__name__)

_DURATION_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(ms|s)\s*$", re.IGNORECASE)
_MESSAGE_RETRY_DELAY_RE = re.compile(
    r"(?:retry\s+in|retryDelay['\"]?\s*[:=]\s*['\"]?)\s*(\d+(?:\.\d+)?)\s*(ms|s)\b",
    re.IGNORECASE,
)

ENGLISH_STOPWORDS: frozenset[str] = frozenset(
    {
        "a",
        "about",
        "above",
        "after",
        "again",
        "against",
        "all",
        "am",
        "an",
        "and",
        "any",
        "are",
        "as",
        "at",
        "be",
        "because",
        "been",
        "before",
        "being",
        "below",
        "between",
        "both",
        "but",
        "by",
        "can",
        "did",
        "do",
        "does",
        "doing",
        "down",
        "during",
        "each",
        "few",
        "for",
        "from",
        "further",
        "had",
        "has",
        "have",
        "having",
        "he",
        "her",
        "here",
        "hers",
        "herself",
        "him",
        "himself",
        "his",
        "how",
        "i",
        "if",
        "in",
        "into",
        "is",
        "it",
        "its",
        "itself",
        "just",
        "me",
        "more",
        "most",
        "my",
        "myself",
        "no",
        "nor",
        "not",
        "now",
        "of",
        "off",
        "on",
        "once",
        "only",
        "or",
        "other",
        "our",
        "ours",
        "ourselves",
        "out",
        "over",
        "own",
        "same",
        "she",
        "should",
        "so",
        "some",
        "such",
        "than",
        "that",
        "the",
        "their",
        "theirs",
        "them",
        "themselves",
        "then",
        "there",
        "these",
        "they",
        "this",
        "those",
        "through",
        "to",
        "too",
        "under",
        "until",
        "up",
        "very",
        "was",
        "we",
        "were",
        "what",
        "when",
        "where",
        "which",
        "while",
        "who",
        "whom",
        "why",
        "will",
        "with",
        "you",
        "your",
        "yours",
        "yourself",
        "yourselves",
    }
)


class LLMProvider(Protocol):
    def embed_texts(self, texts: list[str]) -> list[list[float]]: ...

    def embed_query(self, query: str) -> list[float]: ...

    def contextualize_query(self, *, system_prompt: str, user_prompt: str) -> str: ...

    def stream_answer(self, *, system_prompt: str, user_prompt: str) -> Iterator[str]: ...


class SparseEncoder(Protocol):
    def encode_documents(self, texts: list[str]) -> list[qdrant_models.SparseVector]: ...

    def encode_query(self, query: str) -> qdrant_models.SparseVector: ...


class SparseBM25Encoder:
    """Local BM25 sparse vector encoder backed by fastembed (zero external API keys)."""

    def __init__(self) -> None:
        self._model = SparseTextEmbedding(
            model_name="Qdrant/bm25",
            specific_model_path=".",
            stopwords=set(ENGLISH_STOPWORDS),
        )

    def encode_documents(self, texts: list[str]) -> list[qdrant_models.SparseVector]:
        if not texts:
            return []
        return [
            qdrant_models.SparseVector(
                indices=embedding.indices.tolist(),
                values=embedding.values.tolist(),
            )
            for embedding in self._model.embed(texts)
        ]

    def encode_query(self, query: str) -> qdrant_models.SparseVector:
        embedding = next(iter(self._model.query_embed(query)))
        return qdrant_models.SparseVector(
            indices=embedding.indices.tolist(),
            values=embedding.values.tolist(),
        )


def _is_rate_limit_error(exc: Exception) -> bool:
    if not isinstance(exc, genai_errors.APIError):
        return False
    status = (exc.status or "").upper()
    return exc.code == 429 or status == "RESOURCE_EXHAUSTED"


def is_model_busy_error(exc: Exception) -> bool:
    if isinstance(exc, genai_errors.APIError):
        status = (exc.status or "").upper()
        return exc.code in {503, 529} or status in {"OVERLOADED", "UNAVAILABLE"}
    return getattr(exc, "code", None) in {503, 529} or getattr(exc, "status_code", None) in {
        503,
        529,
    }


def _parse_duration_seconds(raw_value: str) -> float | None:
    match = _DURATION_RE.match(raw_value)
    if match is None:
        return None
    amount = float(match.group(1))
    unit = match.group(2).lower()
    seconds = amount / 1000.0 if unit == "ms" else amount
    return seconds if seconds > 0 else None


def _extract_retry_delay_seconds(exc: Exception) -> float | None:
    raw_delay: str | None = None
    details = getattr(exc, "details", None)
    if isinstance(details, dict):
        nested_error = details.get("error")
        candidate_lists: list[Any] = [details.get("details")]
        if isinstance(nested_error, dict):
            candidate_lists.insert(0, nested_error.get("details"))
        for detail_list in candidate_lists:
            if not isinstance(detail_list, list):
                continue
            for item in detail_list:
                if isinstance(item, dict) and isinstance(item.get("retryDelay"), str):
                    raw_delay = item["retryDelay"]
                    break
            if raw_delay is not None:
                break

    if raw_delay is None:
        message = getattr(exc, "message", None)
        text_to_search = message if isinstance(message, str) and message else str(exc)
        match = _MESSAGE_RETRY_DELAY_RE.search(text_to_search)
        if match is not None:
            raw_delay = f"{match.group(1)}{match.group(2)}"

    return _parse_duration_seconds(raw_delay) if raw_delay is not None else None


class GeminiProvider:
    """Thin Google Gemini adapter for dense embeddings and streamed grounded answers."""

    _MAX_EMBED_BATCH_SIZE = 100
    _BASE_BACKOFF_SECONDS = 2.0
    _MAX_BACKOFF_SECONDS = 60.0

    def __init__(
        self,
        *,
        api_key: str,
        chat_model: str = "gemini-2.5-flash",
        embedding_model: str = "gemini-embedding-001",
        client: Any | None = None,
        max_embed_retries: int = 5,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._api_key = api_key
        self._chat_model = chat_model
        self._embedding_model = embedding_model
        self._client: Any | None = client
        self._max_embed_retries = max_embed_retries
        self._sleep = sleep

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self._api_key:
            raise RuntimeError("GEMINI_API_KEY is not configured.")
        self._client = genai.Client(api_key=self._api_key)
        return self._client

    def _embed_with_retry(
        self,
        *,
        contents: Any,
        task_type: str,
        operation_label: str,
    ) -> Any:
        client = self._get_client()
        for attempt in range(self._max_embed_retries + 1):
            try:
                return client.models.embed_content(
                    model=self._embedding_model,
                    contents=contents,
                    config=genai_types.EmbedContentConfig(task_type=task_type),
                )
            except Exception as exc:
                if not _is_rate_limit_error(exc):
                    raise
                if attempt >= self._max_embed_retries:
                    raise RuntimeError(
                        "Gemini embedding rate limit (429 RESOURCE_EXHAUSTED) persisted "
                        f"after {self._max_embed_retries} retries for {operation_label}."
                    ) from exc
                server_delay = _extract_retry_delay_seconds(exc)
                delay = (
                    server_delay
                    if server_delay is not None
                    else min(
                        self._BASE_BACKOFF_SECONDS * (2**attempt),
                        self._MAX_BACKOFF_SECONDS,
                    )
                )
                logger.warning(
                    "Gemini embedding rate limit hit for %s (attempt %d/%d); "
                    "waiting %.1fs before retrying.",
                    operation_label,
                    attempt + 1,
                    self._max_embed_retries,
                    delay,
                )
                self._sleep(delay)
        raise AssertionError("Unreachable")

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        total_batches = (len(texts) + self._MAX_EMBED_BATCH_SIZE - 1) // self._MAX_EMBED_BATCH_SIZE
        vectors: list[list[float]] = []
        for batch_index, start in enumerate(
            range(0, len(texts), self._MAX_EMBED_BATCH_SIZE), start=1
        ):
            batch = texts[start : start + self._MAX_EMBED_BATCH_SIZE]
            if total_batches > 1:
                logger.info(
                    "Embedding batch %d/%d (%d Policy Passages).",
                    batch_index,
                    total_batches,
                    len(batch),
                )
            response = self._embed_with_retry(
                contents=cast(genai_types.ContentListUnion, batch),
                task_type="RETRIEVAL_DOCUMENT",
                operation_label=f"batch {batch_index}/{total_batches} ({len(batch)} passages)",
            )
            embeddings = response.embeddings or []
            vectors.extend(list(item.values or []) for item in embeddings)
        return vectors

    def embed_query(self, query: str) -> list[float]:
        response = self._embed_with_retry(
            contents=query,
            task_type="RETRIEVAL_QUERY",
            operation_label="query embedding",
        )
        embeddings = response.embeddings or []
        if not embeddings or not embeddings[0].values:
            raise RuntimeError("Gemini returned an empty query embedding.")
        return list(embeddings[0].values)

    def contextualize_query(self, *, system_prompt: str, user_prompt: str) -> str:
        client = self._get_client()
        response = client.models.generate_content(
            model=self._chat_model,
            contents=user_prompt,
            config=genai_types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=0.0,
            ),
        )
        return (response.text or "").strip()

    def stream_answer(self, *, system_prompt: str, user_prompt: str) -> Iterator[str]:
        client = self._get_client()
        stream = client.models.generate_content_stream(
            model=self._chat_model,
            contents=user_prompt,
            config=genai_types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=0.1,
            ),
        )
        for chunk in stream:
            if chunk.text:
                yield chunk.text
