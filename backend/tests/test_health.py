from fastapi.testclient import TestClient
from qdrant_client import QdrantClient

from app.main import create_app


class _UnreachableQdrantClient:
    def get_collections(self) -> object:
        raise ConnectionError("Qdrant connection refused")


def test_health_reports_ok_when_qdrant_is_reachable() -> None:
    qdrant = QdrantClient(":memory:")
    app = create_app(qdrant_client=qdrant)
    client = TestClient(app)

    response = client.get("/api/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["api"] == "ok"
    assert body["qdrant"]["status"] == "connected"
    assert body["qdrant"]["collections_count"] == 0


def test_health_reports_degraded_when_qdrant_is_unreachable() -> None:
    app = create_app(qdrant_client=_UnreachableQdrantClient())  # type: ignore[arg-type]
    client = TestClient(app)

    response = client.get("/api/health")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["api"] == "ok"
    assert body["qdrant"]["status"] == "unreachable"
    assert "error" in body["qdrant"]
