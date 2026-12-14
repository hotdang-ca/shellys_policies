from collections.abc import Iterator
from typing import Any, Protocol, cast

from fastembed import SparseTextEmbedding
from google import genai
from google.genai import types as genai_types
from qdrant_client import models as qdrant_models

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


class GeminiProvider:
    """Thin Google Gemini adapter for dense embeddings and streamed grounded answers."""

    def __init__(
        self,
        *,
        api_key: str,
        chat_model: str = "gemini-2.5-flash",
        embedding_model: str = "gemini-embedding-001",
        client: Any | None = None,
    ) -> None:
        self._api_key = api_key
        self._chat_model = chat_model
        self._embedding_model = embedding_model
        self._client: Any | None = client

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self._api_key:
            raise RuntimeError("GEMINI_API_KEY is not configured.")
        self._client = genai.Client(api_key=self._api_key)
        return self._client

    _MAX_EMBED_BATCH_SIZE = 100

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        client = self._get_client()
        vectors: list[list[float]] = []
        for start in range(0, len(texts), self._MAX_EMBED_BATCH_SIZE):
            batch = texts[start : start + self._MAX_EMBED_BATCH_SIZE]
            response = client.models.embed_content(
                model=self._embedding_model,
                contents=cast(genai_types.ContentListUnion, batch),
                config=genai_types.EmbedContentConfig(task_type="RETRIEVAL_DOCUMENT"),
            )
            embeddings = response.embeddings or []
            vectors.extend(list(item.values or []) for item in embeddings)
        return vectors

    def embed_query(self, query: str) -> list[float]:
        client = self._get_client()
        response = client.models.embed_content(
            model=self._embedding_model,
            contents=query,
            config=genai_types.EmbedContentConfig(task_type="RETRIEVAL_QUERY"),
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
