import hashlib
import re
from datetime import UTC, datetime
from pathlib import Path

from app.config import Settings
from app.models import IngestionResult, PolicyPassage
from app.pdf_parser import parse_policy_document
from app.providers import LLMProvider, SparseEncoder
from app.qdrant_store import PolicyVectorStore

_SLUG_RE = re.compile(r"[^a-z0-9_-]+")


def derive_document_id(filename: str) -> str:
    """Derive a deterministic, URL-safe document_id from a Policy Document filename."""
    stem = Path(filename).stem.lower().strip()
    slug = _SLUG_RE.sub("_", stem).strip("_")
    return slug or "policy_document"


class IngestionService:
    """Shared ingestion pipeline used by both the CLI and Policy Manager API."""

    def __init__(
        self,
        *,
        settings: Settings,
        store: PolicyVectorStore,
        llm_provider: LLMProvider,
        sparse_encoder: SparseEncoder,
    ) -> None:
        self._settings = settings
        self._store = store
        self._llm_provider = llm_provider
        self._sparse_encoder = sparse_encoder

    def ingest_policy_document(self, pdf_path: Path) -> IngestionResult:
        resolved = pdf_path.resolve()
        if not resolved.is_file():
            raise FileNotFoundError(f"Policy Document not found: {resolved}")
        if resolved.suffix.lower() != ".pdf":
            raise ValueError(f"Unsupported Policy Document format: {resolved.name}")

        content_hash = hashlib.sha256(resolved.read_bytes()).hexdigest()
        ingested_at = datetime.now(UTC).isoformat()
        document_id = derive_document_id(resolved.name)

        parsed = parse_policy_document(
            resolved,
            max_chars=self._settings.passage_max_chars,
            overlap_chars=self._settings.passage_overlap_chars,
        )

        passages: list[PolicyPassage] = [
            PolicyPassage(
                document_id=document_id,
                document_title=parsed.document_title,
                filename=resolved.name,
                section_heading=raw.section_heading,
                page_number=raw.page_number,
                passage_index=idx,
                text=raw.text,
                content_hash=content_hash,
                ingested_at=ingested_at,
                page_count=parsed.page_count,
            )
            for idx, raw in enumerate(parsed.passages)
        ]

        embedding_inputs = [
            f"{p.document_title} | {p.section_heading}\n{p.text}" for p in passages
        ]
        dense_vectors = self._llm_provider.embed_texts(embedding_inputs) if passages else []
        sparse_vectors = (
            self._sparse_encoder.encode_documents(embedding_inputs) if passages else []
        )

        self._store.replace_document_passages(
            document_id=document_id,
            passages=passages,
            dense_vectors=dense_vectors,
            sparse_vectors=sparse_vectors,
        )

        return IngestionResult(
            document_id=document_id,
            document_title=parsed.document_title,
            filename=resolved.name,
            page_count=parsed.page_count,
            passage_count=len(passages),
            content_hash=content_hash,
            ingested_at=ingested_at,
        )

    def ingest_directory(self, policies_dir: Path | None = None) -> list[IngestionResult]:
        target_dir = (policies_dir or self._settings.resolved_policies_dir()).resolve()
        if not target_dir.is_dir():
            raise FileNotFoundError(f"Policies directory not found: {target_dir}")

        pdf_paths = sorted(
            p for p in target_dir.iterdir() if p.is_file() and p.suffix.lower() == ".pdf"
        )
        return [self.ingest_policy_document(pdf_path) for pdf_path in pdf_paths]
