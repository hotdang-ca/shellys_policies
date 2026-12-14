import hmac
from pathlib import Path
from typing import Annotated, Any, Protocol, cast

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from qdrant_client import QdrantClient

from app.chat import ChatService
from app.config import Settings
from app.ingestion import IngestionService, derive_document_id
from app.models import (
    AdminVerifyResponse,
    ChatRequest,
    DeletePolicyDocumentResponse,
    IngestionResult,
    PolicyDocumentListResponse,
    ReindexResponse,
)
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


def _find_policy_pdf_by_document_id(policies_dir: Path, document_id: str) -> Path | None:
    base_dir = policies_dir.resolve()
    if not base_dir.is_dir():
        return None
    for path in sorted(base_dir.iterdir()):
        if path.is_file() and path.suffix.lower() == ".pdf":
            if derive_document_id(path.name) == document_id:
                return path
    return None


def _resolve_safe_policy_pdf(
    policies_dir: Path,
    filename: str,
    *,
    require_exists: bool = True,
) -> Path:
    base_dir = policies_dir.resolve()
    cleaned = filename.strip()
    if not cleaned or "/" in cleaned or "\\" in cleaned or ".." in cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Policy Document filename.",
        )
    candidate = (base_dir / cleaned).resolve()
    if not candidate.is_relative_to(base_dir) or candidate.parent != base_dir:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Policy Document path.",
        )
    if candidate.suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF Policy Documents are supported.",
        )
    if require_exists and not candidate.is_file():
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

    def _get_sparse_encoder() -> SparseEncoder:
        if not sparse_holder:
            sparse_holder.append(SparseBM25Encoder())
        return sparse_holder[0]

    def _get_chat_service() -> ChatService:
        return ChatService(
            settings=app_settings,
            store=store,
            llm_provider=provider,
            sparse_encoder=_get_sparse_encoder(),
        )

    def _get_ingestion_service() -> IngestionService:
        return IngestionService(
            settings=app_settings,
            store=store,
            llm_provider=provider,
            sparse_encoder=_get_sparse_encoder(),
        )

    def _require_admin_access(
        x_admin_passcode: Annotated[str | None, Header(alias="X-Admin-Passcode")] = None,
    ) -> None:
        if not app_settings.read_only_mode:
            return
        configured_passcode = app_settings.admin_passcode
        if not configured_passcode:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Policy Manager is in read-only mode and admin unlock is not configured.",
            )
        if not x_admin_passcode or not hmac.compare_digest(
            x_admin_passcode.encode("utf-8"),
            configured_passcode.encode("utf-8"),
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid or missing admin passcode.",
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
        return PolicyDocumentListResponse(
            documents=documents,
            read_only_mode=app_settings.read_only_mode,
        )

    @app.post(
        "/api/admin/verify",
        response_model=AdminVerifyResponse,
        dependencies=[Depends(_require_admin_access)],
    )
    def verify_admin_passcode() -> AdminVerifyResponse:
        return AdminVerifyResponse(
            authorized=True,
            read_only_mode=app_settings.read_only_mode,
        )

    @app.get("/api/policies/documents/{filename:path}")
    def get_policy_document(filename: str) -> FileResponse:
        pdf_path = _resolve_safe_policy_pdf(app_settings.resolved_policies_dir(), filename)
        return FileResponse(
            path=pdf_path,
            media_type="application/pdf",
            headers={"Content-Disposition": f'inline; filename="{pdf_path.name}"'},
        )

    @app.post(
        "/api/policies/upload",
        response_model=IngestionResult,
        status_code=status.HTTP_201_CREATED,
        dependencies=[Depends(_require_admin_access)],
    )
    async def upload_policy_document(file: Annotated[UploadFile, File()]) -> IngestionResult:
        policies_dir = app_settings.resolved_policies_dir()
        target_path = _resolve_safe_policy_pdf(
            policies_dir,
            file.filename or "",
            require_exists=False,
        )

        content = await file.read(app_settings.max_upload_bytes + 1)
        if not content:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded Policy Document is empty.",
            )
        if len(content) > app_settings.max_upload_bytes:
            max_mb = max(1, app_settings.max_upload_bytes // (1024 * 1024))
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"Policy Document exceeds the {max_mb} MB upload limit.",
            )
        if not content.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded Policy Document is not a valid PDF.",
            )

        document_id = derive_document_id(target_path.name)
        existing_collision = _find_policy_pdf_by_document_id(policies_dir, document_id)
        if existing_collision is not None and existing_collision.name != target_path.name:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"A Policy Document with identifier '{document_id}' already exists as "
                    f"'{existing_collision.name}'. Delete it first or upload using the same "
                    "filename."
                ),
            )

        policies_dir.mkdir(parents=True, exist_ok=True)
        existed_before = target_path.exists()
        previous_bytes = target_path.read_bytes() if existed_before else None
        target_path.write_bytes(content)
        try:
            return _get_ingestion_service().ingest_policy_document(target_path)
        except Exception as exc:
            if existed_before and previous_bytes is not None:
                target_path.write_bytes(previous_bytes)
            elif target_path.exists():
                target_path.unlink()
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Unable to index Policy Document: {exc}",
            ) from exc

    @app.delete(
        "/api/policies/{document_id}",
        response_model=DeletePolicyDocumentResponse,
        dependencies=[Depends(_require_admin_access)],
    )
    def delete_policy_document(document_id: str) -> DeletePolicyDocumentResponse:
        policies_dir = app_settings.resolved_policies_dir()
        pdf_path = _find_policy_pdf_by_document_id(policies_dir, document_id)
        indexed_docs = store.list_indexed_documents()
        indexed_match = next(
            (doc for doc in indexed_docs if doc.document_id == document_id),
            None,
        )

        if pdf_path is None and indexed_match is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Policy Document '{document_id}' not found.",
            )

        store.delete_document_passages(document_id)
        if pdf_path is not None and pdf_path.exists():
            pdf_path.unlink()

        resolved_filename = (
            pdf_path.name
            if pdf_path is not None
            else (indexed_match.filename if indexed_match is not None else "")
        )
        return DeletePolicyDocumentResponse(
            document_id=document_id,
            filename=resolved_filename,
            deleted=True,
        )

    @app.post(
        "/api/policies/reindex",
        response_model=ReindexResponse,
        dependencies=[Depends(_require_admin_access)],
    )
    def reindex_all_policy_documents() -> ReindexResponse:
        policies_dir = app_settings.resolved_policies_dir()
        if not policies_dir.is_dir():
            return ReindexResponse(documents=[])
        results = _get_ingestion_service().ingest_directory(policies_dir)
        return ReindexResponse(documents=results)

    @app.post(
        "/api/policies/{document_id}/reindex",
        response_model=IngestionResult,
        dependencies=[Depends(_require_admin_access)],
    )
    def reindex_policy_document(document_id: str) -> IngestionResult:
        policies_dir = app_settings.resolved_policies_dir()
        pdf_path = _find_policy_pdf_by_document_id(policies_dir, document_id)
        if pdf_path is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Policy Document '{document_id}' not found.",
            )
        return _get_ingestion_service().ingest_policy_document(pdf_path)

    return app


app = create_app()
