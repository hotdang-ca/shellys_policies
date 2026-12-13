import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

from qdrant_client import QdrantClient

from app.config import Settings
from app.ingestion import IngestionService
from app.providers import GeminiProvider, LLMProvider, SparseBM25Encoder, SparseEncoder
from app.qdrant_store import PolicyVectorStore


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Ingest Policy Documents into Qdrant with hybrid dense + BM25 vectors."
    )
    parser.add_argument(
        "--document",
        type=Path,
        default=None,
        help="Optional path to a single Policy Document to ingest.",
    )
    parser.add_argument(
        "--policies-dir",
        type=Path,
        default=None,
        help="Optional directory of Policy Documents (defaults to POLICIES_DIR).",
    )
    return parser


def run_cli(
    argv: Sequence[str] | None = None,
    *,
    settings: Settings | None = None,
    qdrant_client: QdrantClient | None = None,
    llm_provider: LLMProvider | None = None,
    sparse_encoder: SparseEncoder | None = None,
) -> int:
    args = _build_parser().parse_args(list(argv) if argv is not None else None)
    app_settings = settings or Settings()

    client = qdrant_client or QdrantClient(
        url=app_settings.qdrant_url,
        api_key=app_settings.qdrant_api_key or None,
        timeout=10,
        check_compatibility=False,
    )
    provider: LLMProvider = llm_provider or GeminiProvider(
        api_key=app_settings.gemini_api_key,
        chat_model=app_settings.gemini_chat_model,
        embedding_model=app_settings.gemini_embedding_model,
    )
    sparse: SparseEncoder = sparse_encoder or SparseBM25Encoder()
    store = PolicyVectorStore(client, app_settings.qdrant_collection)
    service = IngestionService(
        settings=app_settings,
        store=store,
        llm_provider=provider,
        sparse_encoder=sparse,
    )

    if args.document is not None:
        results = [service.ingest_policy_document(args.document)]
    else:
        results = service.ingest_directory(args.policies_dir)

    if not results:
        print("No Policy Documents found to ingest.")
        return 0

    total_passages = sum(r.passage_count for r in results)
    for result in results:
        print(
            f"Indexed {result.filename} ({result.document_title}): "
            f"{result.page_count} pages, {result.passage_count} Policy Passages"
        )
    print(f"Done: {len(results)} Policy Documents, {total_passages} Policy Passages indexed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(run_cli(sys.argv[1:]))
