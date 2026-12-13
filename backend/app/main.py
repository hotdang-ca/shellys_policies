from typing import Any, Protocol

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from qdrant_client import QdrantClient

from app.config import Settings


class QdrantHealthClient(Protocol):
    def get_collections(self) -> Any: ...


def _build_qdrant_client(settings: Settings) -> QdrantClient:
    return QdrantClient(
        url=settings.qdrant_url,
        api_key=settings.qdrant_api_key or None,
        timeout=3,
        check_compatibility=False,
    )


def create_app(
    settings: Settings | None = None,
    qdrant_client: QdrantHealthClient | None = None,
) -> FastAPI:
    app_settings = settings or Settings()
    client: QdrantHealthClient = qdrant_client or _build_qdrant_client(app_settings)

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

    return app


app = create_app()
