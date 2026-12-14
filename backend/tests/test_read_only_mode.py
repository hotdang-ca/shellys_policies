from pathlib import Path

from fastapi.testclient import TestClient
from qdrant_client import QdrantClient

from app.config import Settings
from app.main import create_app
from tests.fakes import FakeLLMProvider, write_sample_policy_document


def _build_pdf_bytes(tmp_path: Path, name: str, html: str) -> bytes:
    staging_path = tmp_path / "_staging" / name
    staging_path.parent.mkdir(parents=True, exist_ok=True)
    write_sample_policy_document(staging_path, html)
    return staging_path.read_bytes()


def test_default_mode_reports_not_read_only_and_allows_mutations_without_passcode(
    tmp_path: Path,
) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    pdf_bytes = _build_pdf_bytes(
        tmp_path,
        "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Breaks</h2>
        <p>Staff working a 6-hour shift receive a paid 15-minute break.</p>
        """,
    )

    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=policies_dir)
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)

    list_resp = client.get("/api/policies")
    assert list_resp.status_code == 200
    assert list_resp.json()["read_only_mode"] is False

    verify_resp = client.post("/api/admin/verify")
    assert verify_resp.status_code == 200
    assert verify_resp.json() == {"authorized": True, "read_only_mode": False}

    upload_resp = client.post(
        "/api/policies/upload",
        files={"file": ("01_handbook.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload_resp.status_code == 201


def test_read_only_mode_blocks_mutations_for_missing_and_invalid_passcodes_while_allowing_reads(
    tmp_path: Path,
) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    write_sample_policy_document(
        policies_dir / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Breaks</h2>
        <p>Staff working a 6-hour shift receive a paid 15-minute break.</p>
        """,
    )
    new_pdf_bytes = _build_pdf_bytes(
        tmp_path,
        "02_new.pdf",
        """
        <h1>New Policy</h1>
        <h2>1. Scope</h2>
        <p>Temporary policy for test.</p>
        """,
    )

    qdrant = QdrantClient(":memory:")
    settings = Settings(
        policies_dir=policies_dir,
        read_only_mode=True,
        admin_passcode="cedar-secret-42",
    )
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)

    # Read endpoints remain open without a passcode
    list_resp = client.get("/api/policies")
    assert list_resp.status_code == 200
    assert list_resp.json()["read_only_mode"] is True

    doc_resp = client.get("/api/policies/documents/01_handbook.pdf")
    assert doc_resp.status_code == 200

    chat_resp = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "What is the break policy?"}]},
    )
    assert chat_resp.status_code == 200

    # Both missing and invalid passcodes are rejected with 403 across all mutation endpoints
    for headers in ({}, {"X-Admin-Passcode": "wrong-passcode"}):
        assert client.post("/api/admin/verify", headers=headers).status_code == 403
        assert (
            client.post(
                "/api/policies/upload",
                files={"file": ("02_new.pdf", new_pdf_bytes, "application/pdf")},
                headers=headers,
            ).status_code
            == 403
        )
        assert client.delete("/api/policies/01_handbook", headers=headers).status_code == 403
        assert client.post("/api/policies/reindex", headers=headers).status_code == 403
        assert (
            client.post("/api/policies/01_handbook/reindex", headers=headers).status_code == 403
        )

    assert (policies_dir / "01_handbook.pdf").is_file()
    assert not (policies_dir / "02_new.pdf").exists()


def test_read_only_mode_fails_closed_when_admin_passcode_is_unset(tmp_path: Path) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    pdf_bytes = _build_pdf_bytes(
        tmp_path,
        "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Breaks</h2>
        <p>Staff working a 6-hour shift receive a paid 15-minute break.</p>
        """,
    )

    qdrant = QdrantClient(":memory:")
    settings = Settings(
        policies_dir=policies_dir,
        read_only_mode=True,
        admin_passcode="",
    )
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)

    for headers in ({}, {"X-Admin-Passcode": ""}, {"X-Admin-Passcode": "anything"}):
        verify_resp = client.post("/api/admin/verify", headers=headers)
        assert verify_resp.status_code == 403
        assert "not configured" in verify_resp.json()["detail"].lower()

        assert (
            client.post(
                "/api/policies/upload",
                files={"file": ("01_handbook.pdf", pdf_bytes, "application/pdf")},
                headers=headers,
            ).status_code
            == 403
        )
        assert client.delete("/api/policies/01_handbook", headers=headers).status_code == 403
        assert client.post("/api/policies/reindex", headers=headers).status_code == 403
        assert (
            client.post("/api/policies/01_handbook/reindex", headers=headers).status_code == 403
        )


def test_read_only_mode_allows_verify_and_all_mutations_with_valid_passcode(
    tmp_path: Path,
) -> None:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir()
    pdf_bytes = _build_pdf_bytes(
        tmp_path,
        "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Breaks</h2>
        <p>Staff working a 6-hour shift receive a paid 15-minute break.</p>
        """,
    )

    qdrant = QdrantClient(":memory:")
    settings = Settings(
        policies_dir=policies_dir,
        read_only_mode=True,
        admin_passcode="cedar-secret-42",
    )
    app = create_app(settings=settings, qdrant_client=qdrant, llm_provider=FakeLLMProvider())
    client = TestClient(app)
    valid_headers = {"X-Admin-Passcode": "cedar-secret-42"}

    verify_resp = client.post("/api/admin/verify", headers=valid_headers)
    assert verify_resp.status_code == 200
    assert verify_resp.json() == {"authorized": True, "read_only_mode": True}

    upload_resp = client.post(
        "/api/policies/upload",
        files={"file": ("01_handbook.pdf", pdf_bytes, "application/pdf")},
        headers=valid_headers,
    )
    assert upload_resp.status_code == 201

    single_reindex_resp = client.post(
        "/api/policies/01_handbook/reindex",
        headers=valid_headers,
    )
    assert single_reindex_resp.status_code == 200

    all_reindex_resp = client.post("/api/policies/reindex", headers=valid_headers)
    assert all_reindex_resp.status_code == 200

    delete_resp = client.delete("/api/policies/01_handbook", headers=valid_headers)
    assert delete_resp.status_code == 200
    assert delete_resp.json()["deleted"] is True
