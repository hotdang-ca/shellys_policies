import json
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
from qdrant_client import QdrantClient

from app.config import Settings
from app.ingest import run_cli
from app.main import create_app
from tests.fakes import FakeLLMProvider, write_sample_policy_document


def _parse_sse(raw_body: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    for block in raw_body.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.removeprefix("event:").strip()
            elif line.startswith("data:"):
                data_lines.append(line.removeprefix("data:").strip())
        if data_lines:
            events.append((event_name, json.loads("\n".join(data_lines))))
    return events


def test_chat_streams_grounded_answer_with_citations_over_sse(tmp_path: Path) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Attendance and Planned Time-Off</h2>
        <p>Staff must submit a written vacation request at least 14 calendar days in advance.</p>
        <h2>2. Staff Meals</h2>
        <p>Team members working a shift of 5 hours or longer receive one complimentary meal.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider(
        answer_factory=lambda _sys, _usr: [
            "Planned vacation requests require ",
            "at least 14 calendar days written notice [1].",
        ]
    )
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "How much notice for planned vacation?"}]},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    events = _parse_sse(response.text)
    event_names = [name for name, _ in events]
    assert event_names[0] == "meta"
    assert "token" in event_names
    assert event_names[-1] == "done"

    meta_payload = events[0][1]
    assert meta_payload["query"] == "How much notice for planned vacation?"
    citations = meta_payload["citations"]
    assert len(citations) >= 1
    first = citations[0]
    assert first["index"] == 1
    assert first["document_id"] == "01_handbook"
    assert first["document_title"] == "Employee Handbook"
    assert first["filename"] == "01_handbook.pdf"
    assert first["section_heading"] == "1. Attendance and Planned Time-Off"
    assert first["page_number"] == 1
    assert "14 calendar days" in first["text"]

    tokens = "".join(payload["text"] for name, payload in events if name == "token")
    assert "14 calendar days" in tokens
    assert "[1]" in tokens
    assert provider.contextualize_calls == []


def test_chat_contextualizes_multi_turn_follow_up_before_qdrant_retrieval(tmp_path: Path) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Employment Classifications</h2>
        <p>Full-Time Staff are scheduled 32 or more hours per week and receive
        extended health benefits.</p>
        <p>Part-Time Staff are scheduled fewer than 32 hours per week and receive
        statutory holiday pay and shift meal benefits from day one.</p>
        <h2>2. Dress Code</h2>
        <p>Closed-toe non-slip black shoes are required for all shifts.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    rewritten_query = "What benefits and hours apply to part-time staff?"
    provider = FakeLLMProvider(
        contextualize_factory=lambda _sys, _usr: rewritten_query,
        answer_factory=lambda _sys, _usr: [
            "Part-Time Staff are scheduled fewer than 32 hours per week and receive "
            "statutory holiday pay and shift meal benefits [1]."
        ],
    )
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={
            "messages": [
                {"role": "user", "content": "What are the benefits for full-time staff?"},
                {
                    "role": "assistant",
                    "content": (
                        "Full-Time Staff work 32+ hours and receive extended health benefits [1]."
                    ),
                },
                {"role": "user", "content": "What about part-time staff?"},
            ]
        },
    )

    assert response.status_code == 200
    assert len(provider.contextualize_calls) == 1
    _ctx_sys, ctx_user = provider.contextualize_calls[0]
    assert "What are the benefits for full-time staff?" in ctx_user
    assert "What about part-time staff?" in ctx_user
    assert provider.embedded_queries == [rewritten_query]

    events = _parse_sse(response.text)
    meta_payload = events[0][1]
    assert meta_payload["query"] == rewritten_query
    assert len(meta_payload["citations"]) >= 1
    assert "Part-Time Staff" in meta_payload["citations"][0]["text"]
    tokens = "".join(payload["text"] for name, payload in events if name == "token")
    assert "statutory holiday pay" in tokens
    assert events[-1][0] == "done"


def test_chat_falls_back_to_latest_message_when_contextualization_returns_blank(
    tmp_path: Path,
) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Dress Code</h2>
        <p>Closed-toe non-slip black shoes are required for all shifts.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider(contextualize_factory=lambda _sys, _usr: "   ")
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={
            "messages": [
                {"role": "user", "content": "Tell me about the handbook."},
                {"role": "assistant", "content": "It covers workplace policies [1]."},
                {"role": "user", "content": "What shoes are required?"},
            ]
        },
    )

    assert response.status_code == 200
    assert len(provider.contextualize_calls) == 1
    assert provider.embedded_queries == ["What shoes are required?"]
    events = _parse_sse(response.text)
    assert events[0][1]["query"] == "What shoes are required?"


def test_chat_refuses_honestly_when_no_policy_passages_are_indexed(tmp_path: Path) -> None:
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider()

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={
            "messages": [
                {"role": "user", "content": "What is the cryptocurrency bonus policy?"}
            ]
        },
    )

    assert response.status_code == 200
    events = _parse_sse(response.text)
    assert events[0][0] == "meta"
    assert events[0][1]["citations"] == []
    tokens = "".join(payload["text"] for name, payload in events if name == "token")
    assert "do not cover" in tokens.lower() or "not covered" in tokens.lower()
    assert events[-1][0] == "done"
    assert provider.last_user_prompt is None


def test_chat_prompts_explicit_refusal_when_question_is_not_covered_by_indexed_documents(
    tmp_path: Path,
) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Dress Code</h2>
        <p>Staff must wear closed-toe non-slip black shoes during all shifts.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider(
        answer_factory=lambda _sys, _usr: [
            "The indexed Policy Documents do not cover a cryptocurrency bonus policy. "
            "Please confirm with management."
        ]
    )
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={
            "messages": [
                {"role": "user", "content": "What is the cryptocurrency bonus policy?"}
            ]
        },
    )

    assert response.status_code == 200
    assert provider.last_system_prompt is not None
    assert "refuse" in provider.last_system_prompt.lower()
    assert "do not cover" in provider.last_system_prompt.lower()

    events = _parse_sse(response.text)
    tokens = "".join(payload["text"] for name, payload in events if name == "token")
    assert "do not cover" in tokens.lower()
    assert events[-1][0] == "done"


def test_chat_retrieves_both_conflicting_documents_and_prompts_conflict_flagging(
    tmp_path: Path,
) -> None:
    write_sample_policy_document(
        tmp_path / "01_employee_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Planned Time-Off Requests</h2>
        <p>For planned vacation time off, staff must submit written notice at least
        14 calendar days in advance.</p>
        """,
    )
    write_sample_policy_document(
        tmp_path / "02_scheduling_policy.pdf",
        """
        <h1>Scheduling &amp; Time-Off Policy</h1>
        <h2>1. Vacation Request Notice</h2>
        <p>For planned vacation time off, staff must submit written notice at least
        21 calendar days in advance.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider(
        answer_factory=lambda _sys, _usr: [
            "There is a conflict between two Policy Documents: the Employee Handbook "
            "states 14 calendar days [1], ",
            "while the Scheduling & Time-Off Policy states 21 calendar days [2]. "
            "Please confirm with management.",
        ]
    )
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={
            "messages": [
                {"role": "user", "content": "How many days advance notice for planned vacation?"}
            ]
        },
    )

    assert response.status_code == 200
    events = _parse_sse(response.text)
    citations = events[0][1]["citations"]
    cited_doc_ids = {c["document_id"] for c in citations}
    assert {"01_employee_handbook", "02_scheduling_policy"}.issubset(cited_doc_ids)

    assert provider.last_system_prompt is not None
    assert "conflict" in provider.last_system_prompt.lower()
    assert "management" in provider.last_system_prompt.lower()

    tokens = "".join(payload["text"] for name, payload in events if name == "token")
    assert "[1]" in tokens
    assert "[2]" in tokens
    assert "conflict" in tokens.lower()


def test_chat_emits_error_event_when_provider_fails_mid_stream(tmp_path: Path) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Dress Code</h2>
        <p>Closed-toe non-slip shoes are required for all shifts.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)

    def _failing_answer(_sys: str, _usr: str) -> list[str]:
        raise RuntimeError("Upstream Gemini quota exceeded")

    provider = FakeLLMProvider(answer_factory=_failing_answer)
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "What shoes are required?"}]},
    )

    assert response.status_code == 200
    events = _parse_sse(response.text)
    error_events = [payload for name, payload in events if name == "error"]
    assert len(error_events) == 1
    error_msg = error_events[0]["message"].lower()
    assert "quota" in error_msg or "unable" in error_msg


def test_policy_document_endpoint_serves_document_and_blocks_path_traversal(
    tmp_path: Path,
) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    write_sample_policy_document(
        policies_dir / "01_handbook.pdf",
        "<h1>Employee Handbook</h1><p>Welcome.</p>",
    )
    secret_file = tmp_path / "secret.pdf"
    write_sample_policy_document(secret_file, "<h1>Secret</h1><p>Do not expose.</p>")
    non_pdf = policies_dir / "notes.txt"
    non_pdf.write_text("not a pdf", encoding="utf-8")

    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=policies_dir)
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)

    ok_response = client.get("/api/policies/documents/01_handbook.pdf")
    assert ok_response.status_code == 200
    assert ok_response.headers["content-type"] == "application/pdf"
    assert ok_response.content.startswith(b"%PDF")

    traversal_response = client.get("/api/policies/documents/..%2Fsecret.pdf")
    assert traversal_response.status_code in {400, 404}

    non_pdf_response = client.get("/api/policies/documents/notes.txt")
    assert non_pdf_response.status_code in {400, 404}

    missing_response = client.get("/api/policies/documents/does_not_exist.pdf")
    assert missing_response.status_code == 404


def test_list_policies_returns_indexed_policy_documents(tmp_path: Path) -> None:
    write_sample_policy_document(
        tmp_path / "01_employee_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Attendance</h2>
        <p>Staff must submit written vacation requests 14 calendar days in advance.</p>
        """,
    )
    write_sample_policy_document(
        tmp_path / "02_scheduling_policy.pdf",
        """
        <h1>Scheduling &amp; Time-Off Policy</h1>
        <h2>1. Vacation Notice</h2>
        <p>Staff must submit written vacation requests 21 calendar days in advance.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider()

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    empty_response = client.get("/api/policies")
    assert empty_response.status_code == 200
    assert empty_response.json() == {"documents": [], "read_only_mode": False}

    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    populated_response = client.get("/api/policies")
    assert populated_response.status_code == 200
    payload = populated_response.json()
    docs = payload["documents"]
    assert [doc["document_id"] for doc in docs] == [
        "01_employee_handbook",
        "02_scheduling_policy",
    ]
    assert docs[0]["document_title"] == "Employee Handbook"
    assert docs[0]["filename"] == "01_employee_handbook.pdf"
    assert docs[0]["page_count"] >= 1
    assert docs[0]["passage_count"] >= 1
    assert docs[0]["ingested_at"]
    assert docs[1]["document_title"] == "Scheduling & Time-Off Policy"
    assert docs[1]["filename"] == "02_scheduling_policy.pdf"


def test_chat_filters_retrieved_policy_passages_by_selected_document_ids(
    tmp_path: Path,
) -> None:
    write_sample_policy_document(
        tmp_path / "01_employee_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Planned Time-Off Requests</h2>
        <p>For planned vacation time off, staff must submit written notice at least
        14 calendar days in advance.</p>
        """,
    )
    write_sample_policy_document(
        tmp_path / "02_scheduling_policy.pdf",
        """
        <h1>Scheduling &amp; Time-Off Policy</h1>
        <h2>1. Vacation Request Notice</h2>
        <p>For planned vacation time off, staff must submit written notice at least
        21 calendar days in advance.</p>
        """,
    )
    write_sample_policy_document(
        tmp_path / "03_food_safety.pdf",
        """
        <h1>Kitchen &amp; Food Safety Policy</h1>
        <h2>1. Cold Storage Temperatures</h2>
        <p>Walk-in refrigeration units must remain at or below 4 degrees Celsius.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider(
        answer_factory=lambda _sys, _usr: [
            "Planned vacation requires 21 calendar days written notice [1]."
        ]
    )
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    single_doc_response = client.post(
        "/api/chat",
        json={
            "messages": [
                {"role": "user", "content": "How many days advance notice for planned vacation?"}
            ],
            "document_ids": ["02_scheduling_policy"],
        },
    )
    assert single_doc_response.status_code == 200
    single_events = _parse_sse(single_doc_response.text)
    single_citations = single_events[0][1]["citations"]
    assert len(single_citations) >= 1
    assert {c["document_id"] for c in single_citations} == {"02_scheduling_policy"}
    assert "21 calendar days" in single_citations[0]["text"]

    multi_doc_response = client.post(
        "/api/chat",
        json={
            "messages": [
                {
                    "role": "user",
                    "content": (
                        "What are the planned vacation notice and cold storage temperature rules?"
                    ),
                }
            ],
            "document_ids": ["01_employee_handbook", "03_food_safety"],
        },
    )
    assert multi_doc_response.status_code == 200
    multi_events = _parse_sse(multi_doc_response.text)
    multi_citations = multi_events[0][1]["citations"]
    assert len(multi_citations) >= 2
    cited_ids = {c["document_id"] for c in multi_citations}
    assert cited_ids == {"01_employee_handbook", "03_food_safety"}
    assert "02_scheduling_policy" not in cited_ids

    unmatched_response = client.post(
        "/api/chat",
        json={
            "messages": [{"role": "user", "content": "How many days notice for vacation?"}],
            "document_ids": ["nonexistent_policy"],
        },
    )
    assert unmatched_response.status_code == 200
    unmatched_events = _parse_sse(unmatched_response.text)
    assert unmatched_events[0][1]["citations"] == []
    tokens = "".join(payload["text"] for name, payload in unmatched_events if name == "token")
    assert "do not cover" in tokens.lower()


def test_chat_system_prompt_instructs_citing_only_directly_supporting_passages(
    tmp_path: Path,
) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Attendance and Planned Time-Off</h2>
        <p>Staff must submit a written vacation request at least 14 calendar days in advance.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    captured_system_prompts: list[str] = []

    def _capture_answer(system_prompt: str, _user_prompt: str) -> list[str]:
        captured_system_prompts.append(system_prompt)
        return ["Vacation requests require 14 calendar days notice [1]."]

    provider = FakeLLMProvider(answer_factory=_capture_answer)
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "How much notice for planned vacation?"}]},
    )
    assert response.status_code == 200
    events = _parse_sse(response.text)
    assert [name for name, _ in events] == ["meta", "token", "done"]
    assert len(events[0][1]["citations"]) >= 1

    assert len(captured_system_prompts) == 1
    prompt_lower = captured_system_prompts[0].lower()
    assert "directly support" in prompt_lower
    assert "tangentially" in prompt_lower


def test_chat_returns_friendly_model_busy_error_with_retrieved_passages_on_529_and_503(
    tmp_path: Path,
) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Attendance and Planned Time-Off</h2>
        <p>Staff must submit a written vacation request at least 14 calendar days in advance.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    ingest_provider = FakeLLMProvider()
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=ingest_provider) == 0

    for status_code, status_name in ((529, "OVERLOADED"), (503, "UNAVAILABLE")):
        raw_error = genai_errors.ServerError(
            status_code,
            {
                "error": {
                    "code": status_code,
                    "message": "The model is currently overloaded.",
                    "status": status_name,
                }
            },
        )

        def _raise_busy(_sys: str, _usr: str, err: Exception = raw_error) -> list[str]:
            raise err

        provider = FakeLLMProvider(answer_factory=_raise_busy)
        app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
        client = TestClient(app)

        response = client.post(
            "/api/chat",
            json={
                "messages": [{"role": "user", "content": "How much notice for planned vacation?"}]
            },
        )
        assert response.status_code == 200
        events = _parse_sse(response.text)
        assert [name for name, _ in events] == ["meta", "error"]
        assert len(events[0][1]["citations"]) >= 1

        error_payload = events[1][1]
        assert error_payload["code"] == "model_busy"
        assert "busy" in error_payload["message"].lower()
        assert "{" not in error_payload["message"]
        assert str(status_code) not in error_payload["message"]


def test_chat_falls_back_to_latest_message_when_contextualize_hits_529(
    tmp_path: Path,
) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Attendance and Planned Time-Off</h2>
        <p>Staff must submit a written vacation request at least 14 calendar days in advance.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    ingest_provider = FakeLLMProvider()
    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=ingest_provider) == 0

    busy_error = genai_errors.ServerError(
        529,
        {"error": {"code": 529, "message": "Overloaded", "status": "OVERLOADED"}},
    )

    def _raise_contextualize(_sys: str, _usr: str) -> str:
        raise busy_error

    def _raise_answer(_sys: str, _usr: str) -> list[str]:
        raise busy_error

    provider = FakeLLMProvider(
        contextualize_factory=_raise_contextualize,
        answer_factory=_raise_answer,
    )
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    response = client.post(
        "/api/chat",
        json={
            "messages": [
                {"role": "user", "content": "Tell me about time off."},
                {"role": "assistant", "content": "Time off rules are in the handbook [1]."},
                {"role": "user", "content": "How much notice for planned vacation?"},
            ]
        },
    )
    assert response.status_code == 200
    events = _parse_sse(response.text)
    assert [name for name, _ in events] == ["meta", "error"]
    assert events[0][1]["query"] == "How much notice for planned vacation?"
    assert len(events[0][1]["citations"]) >= 1
    assert events[1][1]["code"] == "model_busy"
