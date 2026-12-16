from dataclasses import dataclass
from typing import Any

import pytest
from google.genai import errors as genai_errors

from app.providers import GeminiProvider, SparseBM25Encoder


@dataclass
class _FakeEmbedding:
    values: list[float]


@dataclass
class _FakeEmbedResponse:
    embeddings: list[_FakeEmbedding]


@dataclass
class _FakeStreamChunk:
    text: str | None


class _FakeModelsAPI:
    def __init__(self, embed_side_effects: list[Exception | None] | None = None) -> None:
        self.embed_calls: list[dict[str, Any]] = []
        self.generate_calls: list[dict[str, Any]] = []
        self.stream_calls: list[dict[str, Any]] = []
        self._embed_side_effects: list[Exception | None] = list(embed_side_effects or [])

    def embed_content(
        self,
        *,
        model: str,
        contents: Any,
        config: Any,
    ) -> _FakeEmbedResponse:
        self.embed_calls.append({"model": model, "contents": contents, "config": config})
        if self._embed_side_effects:
            effect = self._embed_side_effects.pop(0)
            if effect is not None:
                raise effect
        items = contents if isinstance(contents, list) else [contents]
        return _FakeEmbedResponse(
            embeddings=[_FakeEmbedding(values=[float(idx), 1.0]) for idx, _ in enumerate(items)]
        )

    def generate_content(
        self,
        *,
        model: str,
        contents: str,
        config: Any,
    ) -> _FakeStreamChunk:
        self.generate_calls.append({"model": model, "contents": contents, "config": config})
        return _FakeStreamChunk(text="  What benefits apply to part-time staff?  ")

    def generate_content_stream(
        self,
        *,
        model: str,
        contents: str,
        config: Any,
    ) -> list[_FakeStreamChunk]:
        self.stream_calls.append({"model": model, "contents": contents, "config": config})
        return [
            _FakeStreamChunk(text="First part "),
            _FakeStreamChunk(text=None),
            _FakeStreamChunk(text="second part [1]."),
        ]


class _FakeGenAIClient:
    def __init__(self, embed_side_effects: list[Exception | None] | None = None) -> None:
        self.models = _FakeModelsAPI(embed_side_effects=embed_side_effects)


def test_gemini_embed_texts_batches_to_at_most_100_items_per_call() -> None:
    fake_client = _FakeGenAIClient()
    provider = GeminiProvider(
        api_key="test-key",
        embedding_model="gemini-embedding-001",
        client=fake_client,
    )
    texts = [f"Policy Passage {i}" for i in range(250)]

    vectors = provider.embed_texts(texts)

    assert len(vectors) == 250
    batch_sizes = [len(call["contents"]) for call in fake_client.models.embed_calls]
    assert batch_sizes == [100, 100, 50]
    for call in fake_client.models.embed_calls:
        assert call["model"] == "gemini-embedding-001"
        assert call["config"].task_type == "RETRIEVAL_DOCUMENT"


def test_gemini_embed_texts_short_circuits_on_empty_input() -> None:
    fake_client = _FakeGenAIClient()
    provider = GeminiProvider(api_key="test-key", client=fake_client)

    assert provider.embed_texts([]) == []
    assert fake_client.models.embed_calls == []


def test_gemini_embed_query_uses_retrieval_query_task_type() -> None:
    fake_client = _FakeGenAIClient()
    provider = GeminiProvider(
        api_key="test-key",
        embedding_model="gemini-embedding-001",
        client=fake_client,
    )

    vector = provider.embed_query("How many days notice for vacation?")

    assert vector == [0.0, 1.0]
    assert len(fake_client.models.embed_calls) == 1
    assert fake_client.models.embed_calls[0]["config"].task_type == "RETRIEVAL_QUERY"


def test_gemini_contextualize_query_returns_trimmed_standalone_query() -> None:
    fake_client = _FakeGenAIClient()
    provider = GeminiProvider(
        api_key="test-key",
        chat_model="gemini-2.5-flash",
        client=fake_client,
    )

    rewritten = provider.contextualize_query(
        system_prompt="Rewrite follow-up questions.",
        user_prompt="Latest follow-up question: What about part-time staff?",
    )

    assert rewritten == "What benefits apply to part-time staff?"
    assert len(fake_client.models.generate_calls) == 1
    call = fake_client.models.generate_calls[0]
    assert call["model"] == "gemini-2.5-flash"
    assert call["config"].system_instruction == "Rewrite follow-up questions."
    assert call["config"].temperature == 0.0


def test_gemini_stream_answer_yields_non_empty_text_chunks() -> None:
    fake_client = _FakeGenAIClient()
    provider = GeminiProvider(
        api_key="test-key",
        chat_model="gemini-2.5-flash",
        client=fake_client,
    )

    chunks = list(
        provider.stream_answer(
            system_prompt="Ground answers strictly.",
            user_prompt="Question: Dress code?",
        )
    )

    assert chunks == ["First part ", "second part [1]."]
    assert fake_client.models.stream_calls[0]["model"] == "gemini-2.5-flash"
    assert fake_client.models.stream_calls[0]["config"].system_instruction == (
        "Ground answers strictly."
    )


def test_gemini_provider_raises_clear_error_when_api_key_missing() -> None:
    provider = GeminiProvider(api_key="")
    with pytest.raises(RuntimeError, match="GEMINI_API_KEY"):
        provider.embed_query("Dress code")


def test_sparse_bm25_encoder_runs_offline_deterministically() -> None:
    encoder = SparseBM25Encoder()

    doc_vectors = encoder.encode_documents(
        ["Staff must submit written vacation requests 14 calendar days in advance."]
    )
    query_vector = encoder.encode_query("vacation notice 14 calendar days")

    assert len(doc_vectors) == 1
    assert len(doc_vectors[0].indices) > 0
    assert len(query_vector.indices) > 0
    assert set(doc_vectors[0].indices) & set(query_vector.indices)


def _make_client_error(
    code: int,
    *,
    status: str,
    message: str,
    retry_delay: str | None = None,
) -> genai_errors.ClientError:
    error_body: dict[str, Any] = {
        "code": code,
        "message": message,
        "status": status,
    }
    if retry_delay is not None:
        error_body["details"] = [
            {
                "@type": "type.googleapis.com/google.rpc.RetryInfo",
                "retryDelay": retry_delay,
            }
        ]
    return genai_errors.ClientError(code, {"error": error_body})


def test_gemini_embed_texts_retries_on_429_respecting_structured_retry_delay() -> None:
    rate_limit_error = _make_client_error(
        429,
        status="RESOURCE_EXHAUSTED",
        message="Quota exceeded for embed_content.",
        retry_delay="12.5s",
    )
    fake_client = _FakeGenAIClient(embed_side_effects=[None, rate_limit_error, None])
    sleeps: list[float] = []
    provider = GeminiProvider(
        api_key="test-key",
        embedding_model="gemini-embedding-001",
        client=fake_client,
        sleep=sleeps.append,
    )

    texts = [f"Policy Passage {i}" for i in range(150)]
    vectors = provider.embed_texts(texts)

    assert len(vectors) == 150
    assert [len(call["contents"]) for call in fake_client.models.embed_calls] == [100, 50, 50]
    assert sleeps == [12.5]


def test_gemini_embed_query_retries_on_429_parsing_message_retry_delay() -> None:
    rate_limit_error = _make_client_error(
        429,
        status="RESOURCE_EXHAUSTED",
        message="Quota exceeded. Please retry in 3.5s.",
    )
    fake_client = _FakeGenAIClient(embed_side_effects=[rate_limit_error, None])
    sleeps: list[float] = []
    provider = GeminiProvider(
        api_key="test-key",
        embedding_model="gemini-embedding-001",
        client=fake_client,
        sleep=sleeps.append,
    )

    vector = provider.embed_query("What is the dress code?")

    assert vector == [0.0, 1.0]
    assert len(fake_client.models.embed_calls) == 2
    assert sleeps == [3.5]


def test_gemini_embed_texts_uses_bounded_exponential_backoff_without_retry_delay(
    caplog: pytest.LogCaptureFixture,
) -> None:
    bare_429 = _make_client_error(
        429,
        status="RESOURCE_EXHAUSTED",
        message="Resource has been exhausted.",
    )
    fake_client = _FakeGenAIClient(
        embed_side_effects=[bare_429, bare_429, bare_429, bare_429, bare_429, bare_429, None]
    )
    sleeps: list[float] = []
    provider = GeminiProvider(
        api_key="test-key",
        embedding_model="gemini-embedding-001",
        client=fake_client,
        max_embed_retries=6,
        sleep=sleeps.append,
    )

    with caplog.at_level("WARNING", logger="app.providers"):
        vectors = provider.embed_texts(["Policy Passage 1"])

    assert len(vectors) == 1
    assert sleeps == [2.0, 4.0, 8.0, 16.0, 32.0, 60.0]
    assert any("rate limit hit" in record.message for record in caplog.records)


def test_gemini_embed_texts_parses_millisecond_retry_delay() -> None:
    ms_429 = _make_client_error(
        429,
        status="RESOURCE_EXHAUSTED",
        message="Quota exceeded.",
        retry_delay="1500ms",
    )
    fake_client = _FakeGenAIClient(embed_side_effects=[ms_429, None])
    sleeps: list[float] = []
    provider = GeminiProvider(
        api_key="test-key",
        client=fake_client,
        sleep=sleeps.append,
    )

    vectors = provider.embed_texts(["Policy Passage 1"])

    assert len(vectors) == 1
    assert sleeps == [1.5]


def test_gemini_embed_texts_fails_cleanly_after_max_retries_exhausted() -> None:
    persistent_429 = _make_client_error(
        429,
        status="RESOURCE_EXHAUSTED",
        message="Quota exceeded. Please retry in 5s.",
    )
    fake_client = _FakeGenAIClient(
        embed_side_effects=[persistent_429, persistent_429, persistent_429]
    )
    sleeps: list[float] = []
    provider = GeminiProvider(
        api_key="test-key",
        client=fake_client,
        max_embed_retries=2,
        sleep=sleeps.append,
    )

    with pytest.raises(RuntimeError, match="429 RESOURCE_EXHAUSTED.*2 retries") as exc_info:
        provider.embed_texts(["Policy Passage 1"])

    assert exc_info.value.__cause__ is persistent_429
    assert len(fake_client.models.embed_calls) == 3
    assert sleeps == [5.0, 5.0]


@pytest.mark.parametrize(
    ("status_code", "status_text"),
    [
        (400, "INVALID_ARGUMENT"),
        (403, "PERMISSION_DENIED"),
    ],
)
def test_gemini_embed_fails_immediately_on_non_rate_limit_4xx_errors(
    status_code: int,
    status_text: str,
) -> None:
    client_error = _make_client_error(
        status_code,
        status=status_text,
        message="Request rejected.",
    )
    fake_client = _FakeGenAIClient(embed_side_effects=[client_error])
    sleeps: list[float] = []
    provider = GeminiProvider(
        api_key="test-key",
        client=fake_client,
        sleep=sleeps.append,
    )

    with pytest.raises(genai_errors.ClientError) as exc_info:
        provider.embed_texts(["Policy Passage 1"])

    assert exc_info.value.code == status_code
    assert len(fake_client.models.embed_calls) == 1
    assert sleeps == []
