from pathlib import Path

from fastapi.testclient import TestClient
from qdrant_client import QdrantClient

from app.config import Settings
from app.main import create_app
from tests.fakes import FakeLLMProvider, parse_sse, write_sample_policy_document


def _build_pdf_bytes(tmp_path: Path, name: str, html: str) -> bytes:
    staging_path = tmp_path / "_staging" / name
    staging_path.parent.mkdir(parents=True, exist_ok=True)
    write_sample_policy_document(staging_path, html)
    return staging_path.read_bytes()


def test_upload_policy_document_saves_indexes_and_is_immediately_searchable(
    tmp_path: Path,
) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    pdf_bytes = _build_pdf_bytes(
        tmp_path,
        "05_patio_safety.pdf",
        """
        <h1>Patio Safety Policy</h1>
        <h2>1. Heater Clearance</h2>
        <p>Outdoor patio heaters must maintain at least 36 inches of clearance from awnings.</p>
        """,
    )

    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=policies_dir)
    provider = FakeLLMProvider(
        answer_factory=lambda _sys, _usr: [
            "Outdoor patio heaters require at least 36 inches of clearance from awnings [1]."
        ]
    )
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=provider)
    client = TestClient(app)

    upload_resp = client.post(
        "/api/policies/upload",
        files={"file": ("05_patio_safety.pdf", pdf_bytes, "application/pdf")},
    )

    assert upload_resp.status_code == 201
    uploaded = upload_resp.json()
    assert uploaded["document_id"] == "05_patio_safety"
    assert uploaded["document_title"] == "Patio Safety Policy"
    assert uploaded["filename"] == "05_patio_safety.pdf"
    assert uploaded["page_count"] == 1
    assert uploaded["passage_count"] >= 1
    assert (policies_dir / "05_patio_safety.pdf").is_file()

    list_resp = client.get("/api/policies")
    assert list_resp.status_code == 200
    docs = list_resp.json()["documents"]
    assert len(docs) == 1
    assert docs[0]["document_id"] == "05_patio_safety"

    chat_resp = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "What is the patio heater clearance?"}]},
    )
    assert chat_resp.status_code == 200
    events = parse_sse(chat_resp.text)
    meta = next(payload for name, payload in events if name == "meta")
    assert meta["citations"][0]["document_id"] == "05_patio_safety"
    assert "36 inches" in meta["citations"][0]["text"]


def test_upload_rejects_invalid_type_spoofed_bytes_oversized_and_traversal_without_side_effects(
    tmp_path: Path,
) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=policies_dir, max_upload_bytes=1024)
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)

    non_pdf = client.post(
        "/api/policies/upload",
        files={"file": ("notes.txt", b"Plain text policy", "text/plain")},
    )
    assert non_pdf.status_code == 400
    assert "PDF" in non_pdf.json()["detail"]

    spoofed_pdf = client.post(
        "/api/policies/upload",
        files={"file": ("fake.pdf", b"not actually a pdf", "application/pdf")},
    )
    assert spoofed_pdf.status_code == 400
    assert "valid PDF" in spoofed_pdf.json()["detail"]

    oversized_pdf = client.post(
        "/api/policies/upload",
        files={"file": ("huge.pdf", b"%PDF-1.4\n" + b"0" * 2048, "application/pdf")},
    )
    assert oversized_pdf.status_code == 413
    assert "limit" in oversized_pdf.json()["detail"].lower()

    traversal = client.post(
        "/api/policies/upload",
        files={"file": ("../escape.pdf", b"%PDF-1.4\n", "application/pdf")},
    )
    assert traversal.status_code == 400

    assert list(policies_dir.iterdir()) == []
    assert not qdrant.collection_exists(settings.qdrant_collection)


def test_upload_rejects_colliding_document_id_under_different_filename(tmp_path: Path) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    pdf_bytes = _build_pdf_bytes(
        tmp_path,
        "my_policy.pdf",
        """
        <h1>Patio Policy</h1>
        <h2>1. Hours</h2>
        <p>Patio service closes at 10 PM.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=policies_dir)
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)

    first = client.post(
        "/api/policies/upload",
        files={"file": ("my_policy.pdf", pdf_bytes, "application/pdf")},
    )
    assert first.status_code == 201

    collision = client.post(
        "/api/policies/upload",
        files={"file": ("My Policy.pdf", pdf_bytes, "application/pdf")},
    )
    assert collision.status_code == 409
    assert "my_policy.pdf" in collision.json()["detail"]
    assert [p.name for p in policies_dir.iterdir()] == ["my_policy.pdf"]


def test_delete_policy_document_removes_disk_file_and_qdrant_passages(tmp_path: Path) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    pdf_bytes = _build_pdf_bytes(
        tmp_path,
        "06_catering.pdf",
        """
        <h1>Catering Guidelines</h1>
        <h2>1. Deposit Policy</h2>
        <p>Private catering bookings require a 50 percent deposit 10 days before the event.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=policies_dir)
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)

    upload_resp = client.post(
        "/api/policies/upload",
        files={"file": ("06_catering.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload_resp.status_code == 201
    assert (policies_dir / "06_catering.pdf").is_file()
    assert qdrant.count(collection_name=settings.qdrant_collection).count >= 1

    delete_resp = client.delete("/api/policies/06_catering")
    assert delete_resp.status_code == 200
    payload = delete_resp.json()
    assert payload["document_id"] == "06_catering"
    assert payload["filename"] == "06_catering.pdf"
    assert payload["deleted"] is True

    assert not (policies_dir / "06_catering.pdf").exists()
    assert qdrant.count(collection_name=settings.qdrant_collection).count == 0
    assert client.get("/api/policies").json()["documents"] == []

    missing_resp = client.delete("/api/policies/does_not_exist")
    assert missing_resp.status_code == 404


def test_reindex_single_and_all_policy_documents_is_idempotent_with_zero_duplicates(
    tmp_path: Path,
) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    write_sample_policy_document(
        policies_dir / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Time-Off Notice</h2>
        <p>Staff must submit written vacation requests at least 14 calendar days in advance.</p>
        """,
    )
    write_sample_policy_document(
        policies_dir / "02_kitchen.pdf",
        """
        <h1>Kitchen Standards</h1>
        <h2>1. Thermometer Calibration</h2>
        <p>Probe thermometers must be calibrated at the start of every shift.</p>
        """,
    )

    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=policies_dir)
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)

    all_first = client.post("/api/policies/reindex")
    assert all_first.status_code == 200
    first_docs = all_first.json()["documents"]
    assert {doc["document_id"] for doc in first_docs} == {"01_handbook", "02_kitchen"}
    first_total_points = qdrant.count(collection_name=settings.qdrant_collection).count
    assert first_total_points >= 2

    single_resp = client.post("/api/policies/01_handbook/reindex")
    assert single_resp.status_code == 200
    assert single_resp.json()["document_id"] == "01_handbook"
    assert qdrant.count(collection_name=settings.qdrant_collection).count == first_total_points

    all_second = client.post("/api/policies/reindex")
    assert all_second.status_code == 200
    assert qdrant.count(collection_name=settings.qdrant_collection).count == first_total_points

    missing_resp = client.post("/api/policies/unknown_policy/reindex")
    assert missing_resp.status_code == 404
