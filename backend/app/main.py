from pathlib import Path
from typing import Any, Protocol, cast

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from qdrant_client import QdrantClient

from app.chat import ChatService
from app.config import Settings
from app.models import ChatRequest, PolicyDocumentListResponse
from app.providers import GeminiProvider, LLMProvider, SparseBM25Encoder, SparseEncoder
from app.qdrant_store import PolicyVectorStore, QdrantVectorClient


class QdrantHealthClient(Protocol):
    def get_collections(self) -> Any: ...


def _build_qdrant_client(settings: Settings) -> QdrantClient:
    return QdrantClient(
        url=settings.qdrant_url,
        api_key=settings.qdrant_api_key or None,
        timeout=3,
        check_compatibility=False,
    )


def _resolve_safe_policy_pdf(policies_dir: Path, filename: str) -> Path:
    base_dir = policies_dir.resolve()
    if not filename or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Policy Document filename.",
        )
    candidate = (base_dir / filename).resolve()
    if not candidate.is_relative_to(base_dir) or candidate.parent != base_dir:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Policy Document path.",
        )
    if candidate.suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported Policy Document format.",
        )
    if not candidate.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Policy Document not found.",
        )
    return candidate


def create_app(
    settings: Settings | None = None,
    qdrant_client: QdrantHealthClient | None = None,
    llm_provider: LLMProvider | None = None,
    sparse_encoder: SparseEncoder | None = None,
) -> FastAPI:
    app_settings = settings or Settings()
    client: QdrantHealthClient = qdrant_client or _build_qdrant_client(app_settings)
    provider: LLMProvider = llm_provider or GeminiProvider(
        api_key=app_settings.gemini_api_key,
        chat_model=app_settings.gemini_chat_model,
        embedding_model=app_settings.gemini_embedding_model,
    )
    sparse_holder: list[SparseEncoder] = [sparse_encoder] if sparse_encoder is not None else []
    store = PolicyVectorStore(
        cast(QdrantVectorClient, client),
        app_settings.qdrant_collection,
    )

    def _get_chat_service() -> ChatService:
        if not sparse_holder:
            sparse_holder.append(SparseBM25Encoder())
        return ChatService(
            settings=app_settings,
            store=store,
            llm_provider=provider,
            sparse_encoder=sparse_holder[0],
        )

    app = FastAPI(
        title="Shelly's Policies API",
        version="0.1.0",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> JSONResponse:
        try:
            collections = client.get_collections()
            collections_count = len(collections.collections)
        except Exception as exc:
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={
                    "status": "degraded",
                    "api": "ok",
                    "qdrant": {
                        "status": "unreachable",
                        "error": str(exc),
                    },
                },
            )

        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "status": "ok",
                "api": "ok",
                "qdrant": {
                    "status": "connected",
                    "collections_count": collections_count,
                },
            },
        )

    @app.post("/api/chat")
    def chat(request: ChatRequest) -> StreamingResponse:
        chat_service = _get_chat_service()
        return StreamingResponse(
            chat_service.stream_chat(request),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    @app.get("/api/policies", response_model=PolicyDocumentListResponse)
    def list_policies() -> PolicyDocumentListResponse:
        try:
            documents = store.list_indexed_documents()
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Unable to list indexed Policy Documents: {exc}",
            ) from exc
        return PolicyDocumentListResponse(documents=documents)

    @app.get("/api/policies/documents/{filename:path}")
    def get_policy_document(filename: str) -> FileResponse:
        pdf_path = _resolve_safe_policy_pdf(app_settings.resolved_policies_dir(), filename)
        return FileResponse(
            path=pdf_path,
            media_type="application/pdf",
            headers={"Content-Disposition": f'inline; filename="{pdf_path.name}"'},
        )

    return app


app = create_app()
