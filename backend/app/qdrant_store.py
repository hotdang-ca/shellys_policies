import uuid
from typing import Any, Protocol

from qdrant_client import models

from app.models import Citation, PolicyDocumentSummary, PolicyPassage

_POINT_NAMESPACE = uuid.UUID("a346e0b8-9d2a-4c9b-83b5-63a845875f7b")
DENSE_VECTOR_NAME = "dense"
SPARSE_VECTOR_NAME = "sparse"


class QdrantVectorClient(Protocol):
    def collection_exists(self, collection_name: str, **kwargs: Any) -> bool: ...

    def create_collection(
        self,
        collection_name: str,
        vectors_config: Any = None,
        sparse_vectors_config: Any = None,
        **kwargs: Any,
    ) -> Any: ...

    def create_payload_index(
        self,
        collection_name: str,
        field_name: str,
        field_schema: Any = None,
        **kwargs: Any,
    ) -> Any: ...

    def delete(
        self,
        collection_name: str,
        points_selector: Any,
        wait: bool = True,
        **kwargs: Any,
    ) -> Any: ...

    def upsert(
        self,
        collection_name: str,
        points: Any,
        wait: bool = True,
        **kwargs: Any,
    ) -> Any: ...

    def query_points(
        self,
        collection_name: str,
        *,
        query: Any = None,
        prefetch: Any = None,
        query_filter: Any = None,
        limit: int = 10,
        with_payload: bool = True,
    ) -> Any: ...

    def scroll(
        self,
        collection_name: str,
        *,
        limit: int = 10,
        offset: Any = None,
        with_payload: bool = True,
        with_vectors: bool = False,
    ) -> tuple[list[Any], Any]: ...


class PolicyVectorStore:
    """Qdrant vector store for hybrid dense + BM25 sparse Policy Passages."""

    def __init__(self, client: QdrantVectorClient, collection_name: str) -> None:
        self._client = client
        self._collection_name = collection_name

    def ensure_collection(self, dense_dim: int) -> None:
        if self._client.collection_exists(self._collection_name):
            return
        self._client.create_collection(
            collection_name=self._collection_name,
            vectors_config={
                DENSE_VECTOR_NAME: models.VectorParams(
                    size=dense_dim,
                    distance=models.Distance.COSINE,
                )
            },
            sparse_vectors_config={
                SPARSE_VECTOR_NAME: models.SparseVectorParams(
                    modifier=models.Modifier.IDF,
                )
            },
        )
        if type(getattr(self._client, "_client", None)).__name__ != "QdrantLocal":
            self._client.create_payload_index(
                collection_name=self._collection_name,
                field_name="document_id",
                field_schema=models.PayloadSchemaType.KEYWORD,
            )

    def delete_document_passages(self, document_id: str) -> None:
        if not self._client.collection_exists(self._collection_name):
            return
        self._client.delete(
            collection_name=self._collection_name,
            points_selector=models.FilterSelector(
                filter=models.Filter(
                    must=[
                        models.FieldCondition(
                            key="document_id",
                            match=models.MatchValue(value=document_id),
                        )
                    ]
                )
            ),
            wait=True,
        )

    def replace_document_passages(
        self,
        *,
        document_id: str,
        passages: list[PolicyPassage],
        dense_vectors: list[list[float]],
        sparse_vectors: list[models.SparseVector],
    ) -> None:
        if not passages:
            self.delete_document_passages(document_id)
            return

        self.ensure_collection(dense_dim=len(dense_vectors[0]))
        self.delete_document_passages(document_id)

        points: list[models.PointStruct] = []
        for passage, dense, sparse in zip(passages, dense_vectors, sparse_vectors, strict=True):
            point_id = str(
                uuid.uuid5(_POINT_NAMESPACE, f"{document_id}:{passage.passage_index}")
            )
            points.append(
                models.PointStruct(
                    id=point_id,
                    vector={
                        DENSE_VECTOR_NAME: dense,
                        SPARSE_VECTOR_NAME: sparse,
                    },
                    payload=passage.model_dump(),
                )
            )

        self._client.upsert(
            collection_name=self._collection_name,
            points=points,
            wait=True,
        )

    def search_hybrid(
        self,
        *,
        dense_vector: list[float],
        sparse_vector: models.SparseVector,
        limit: int = 6,
        document_ids: list[str] | None = None,
    ) -> list[Citation]:
        if not self._client.collection_exists(self._collection_name):
            return []

        normalized_ids = [doc_id.strip() for doc_id in (document_ids or []) if doc_id.strip()]
        query_filter: models.Filter | None = None
        if normalized_ids:
            query_filter = models.Filter(
                must=[
                    models.FieldCondition(
                        key="document_id",
                        match=models.MatchAny(any=normalized_ids),
                    )
                ]
            )

        prefetch_limit = max(limit * 3, 12)
        prefetches: list[models.Prefetch] = [
            models.Prefetch(
                query=dense_vector,
                using=DENSE_VECTOR_NAME,
                filter=query_filter,
                limit=prefetch_limit,
            )
        ]
        if sparse_vector.indices:
            prefetches.append(
                models.Prefetch(
                    query=sparse_vector,
                    using=SPARSE_VECTOR_NAME,
                    filter=query_filter,
                    limit=prefetch_limit,
                )
            )

        response = self._client.query_points(
            collection_name=self._collection_name,
            prefetch=prefetches,
            query=models.FusionQuery(fusion=models.Fusion.RRF),
            query_filter=query_filter,
            limit=limit,
            with_payload=True,
        )

        citations: list[Citation] = []
        for rank, point in enumerate(response.points, start=1):
            payload: dict[str, Any] = dict(point.payload or {})
            citations.append(
                Citation(
                    index=rank,
                    document_id=str(payload.get("document_id", "")),
                    document_title=str(payload.get("document_title", "")),
                    filename=str(payload.get("filename", "")),
                    section_heading=str(payload.get("section_heading", "")),
                    page_number=int(payload.get("page_number", 1)),
                    text=str(payload.get("text", "")),
                    score=float(point.score),
                )
            )
        return citations

    def list_indexed_documents(self) -> list[PolicyDocumentSummary]:
        if not self._client.collection_exists(self._collection_name):
            return []

        grouped: dict[str, PolicyDocumentSummary] = {}
        next_offset: Any = None
        while True:
            records, next_offset = self._client.scroll(
                collection_name=self._collection_name,
                limit=256,
                offset=next_offset,
                with_payload=True,
                with_vectors=False,
            )
            for record in records:
                payload: dict[str, Any] = dict(record.payload or {})
                document_id = str(payload.get("document_id", "")).strip()
                if not document_id:
                    continue
                page_count = max(1, int(payload.get("page_count", 1)))
                ingested_at = str(payload.get("ingested_at", ""))
                existing = grouped.get(document_id)
                if existing is None:
                    grouped[document_id] = PolicyDocumentSummary(
                        document_id=document_id,
                        document_title=str(payload.get("document_title", document_id)),
                        filename=str(payload.get("filename", "")),
                        page_count=page_count,
                        passage_count=1,
                        ingested_at=ingested_at,
                    )
                else:
                    existing.passage_count += 1
                    existing.page_count = max(existing.page_count, page_count)
                    if ingested_at > existing.ingested_at:
                        existing.ingested_at = ingested_at

            if next_offset is None or not records:
                break

        summaries = list(grouped.values())
        summaries.sort(key=lambda item: (item.filename.lower(), item.document_title.lower()))
        return summaries
