from pathlib import Path

from qdrant_client import QdrantClient, models

from app.config import Settings
from app.ingest import run_cli
from tests.fakes import FakeLLMProvider, write_sample_policy_document


def test_cli_ingestion_parses_section_aware_passages_with_hybrid_vectors(
    tmp_path: Path,
) -> None:
    write_sample_policy_document(
        tmp_path / "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Time-Off Notice</h2>
        <p>Staff must submit written vacation requests at least 14 calendar days in advance.</p>
        <h2>2. Staff Meals</h2>
        <p>Team members working a shift of 5 hours or longer receive one complimentary meal.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider()

    exit_code = run_cli(
        [],
        settings=settings,
        qdrant_client=qdrant,
        llm_provider=provider,
    )

    assert exit_code == 0
    points, _ = qdrant.scroll(
        collection_name=settings.qdrant_collection,
        with_payload=True,
        with_vectors=True,
        limit=50,
    )
    assert len(points) >= 2

    headings = {str(p.payload["section_heading"]) for p in points if p.payload}
    assert "1. Time-Off Notice" in headings
    assert "2. Staff Meals" in headings

    for point in points:
        assert point.payload is not None
        assert point.payload["document_id"] == "01_handbook"
        assert point.payload["document_title"] == "Employee Handbook"
        assert point.payload["filename"] == "01_handbook.pdf"
        assert point.payload["page_number"] >= 1
        assert isinstance(point.vector, dict)
        assert "dense" in point.vector
        assert "sparse" in point.vector
        dense_vec = point.vector["dense"]
        sparse_vec = point.vector["sparse"]
        assert isinstance(dense_vec, list)
        assert len(dense_vec) == provider.embedding_dim
        assert isinstance(sparse_vec, models.SparseVector)
        assert len(sparse_vec.indices) > 0


def test_cli_reingestion_is_idempotent_with_zero_duplicate_passages(
    tmp_path: Path,
) -> None:
    pdf_path = tmp_path / "01_handbook.pdf"
    write_sample_policy_document(
        pdf_path,
        """
        <h1>Employee Handbook</h1>
        <h2>1. Time-Off Notice</h2>
        <p>Staff must submit written vacation requests at least 14 calendar days in advance.</p>
        <h2>2. Staff Meals</h2>
        <p>Team members working a shift of 5 hours or longer receive one complimentary meal.</p>
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider()

    first_code = run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider)
    first_count = qdrant.count(collection_name=settings.qdrant_collection).count

    second_code = run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider)
    second_count = qdrant.count(collection_name=settings.qdrant_collection).count

    assert first_code == 0
    assert second_code == 0
    assert first_count >= 2
    assert second_count == first_count


def test_multi_page_section_preserves_page_numbers_across_policy_passages(
    tmp_path: Path,
) -> None:
    long_paragraphs = "".join(
        f"<p>Paragraph {i}: All kitchen staff must log cooler temperatures every two hours "
        "and record corrective actions in the daily food safety binder.</p>"
        for i in range(1, 35)
    )
    write_sample_policy_document(
        tmp_path / "03_kitchen.pdf",
        f"""
        <h1>Kitchen Standards</h1>
        <h2>1. Cold Storage Procedures</h2>
        {long_paragraphs}
        """,
    )
    qdrant = QdrantClient(":memory:")
    settings = Settings(
        policies_dir=tmp_path,
        passage_max_chars=800,
        passage_overlap_chars=100,
    )
    provider = FakeLLMProvider()

    assert run_cli([], settings=settings, qdrant_client=qdrant, llm_provider=provider) == 0

    points, _ = qdrant.scroll(
        collection_name=settings.qdrant_collection,
        with_payload=True,
        limit=50,
    )
    page_numbers = {int(p.payload["page_number"]) for p in points if p.payload}
    assert 1 in page_numbers
    assert 2 in page_numbers
