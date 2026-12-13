import json
from collections.abc import Iterator

from app.config import Settings
from app.models import (
    ChatErrorEvent,
    ChatMetaEvent,
    ChatRequest,
    ChatTokenEvent,
    Citation,
)
from app.providers import LLMProvider, SparseEncoder
from app.qdrant_store import PolicyVectorStore

GROUNDED_SYSTEM_PROMPT = (
    "You are the workplace policy assistant for Shelly's Indigenous Bistro.\n\n"
    "Follow these strict rules for every answer:\n"
    "1. Ground every factual claim exclusively in the numbered Policy Passages provided "
    "below. Never invent, extrapolate, or rely on outside knowledge.\n"
    "2. Attach inline numbered Citations such as [1] or [2] immediately after every "
    "factual claim supported by a Policy Passage. Only cite numbers that appear in the "
    "provided Policy Passages.\n"
    "3. If the provided Policy Passages do not contain enough information to answer the "
    "question, explicitly refuse by stating that the indexed Policy Documents do not "
    "cover that topic and advise the staff member to confirm with management. Do not "
    "fabricate policy guidance.\n"
    "4. If two Policy Passages from different Policy Documents state conflicting rules, "
    "cite both Policy Passages (for example, [1] and [2]) and explicitly flag the "
    "conflict for management confirmation.\n"
    "5. Keep answers clear, concise, and practical for busy restaurant staff."
)

NO_PASSAGES_REFUSAL = (
    "I could not find any relevant Policy Passages in the indexed Policy Documents to answer "
    "that question. Because the indexed Policy Documents do not cover this topic, please confirm "
    "with the General Manager or Shift Supervisor."
)


def _format_sse(event: str, payload: dict[str, object]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n"


def build_user_prompt(question: str, citations: list[Citation]) -> str:
    passage_blocks = [
        (
            f"[{citation.index}] Policy Document: {citation.document_title} "
            f"| Section: {citation.section_heading} "
            f"| Page: {citation.page_number}\n"
            f"{citation.text}"
        )
        for citation in citations
    ]
    joined_passages = "\n\n".join(passage_blocks)
    return (
        f"Question: {question}\n\n"
        f"Retrieved Policy Passages:\n{joined_passages}\n\n"
        "Answer using only the Policy Passages above, with inline [n] Citations."
    )


class ChatService:
    """Retrieves hybrid Policy Passages and streams grounded SSE answers with Citations."""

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

    def stream_chat(self, request: ChatRequest) -> Iterator[str]:
        latest_message = request.messages[-1].content.strip()
        try:
            dense_vector = self._llm_provider.embed_query(latest_message)
            sparse_vector = self._sparse_encoder.encode_query(latest_message)
            citations = self._store.search_hybrid(
                dense_vector=dense_vector,
                sparse_vector=sparse_vector,
                limit=self._settings.retrieval_top_k,
            )
        except Exception as exc:
            error_event = ChatErrorEvent(message=f"Unable to retrieve Policy Passages: {exc}")
            yield _format_sse("error", error_event.model_dump())
            return

        meta_event = ChatMetaEvent(query=latest_message, citations=citations)
        yield _format_sse("meta", meta_event.model_dump())

        if not citations:
            token_event = ChatTokenEvent(text=NO_PASSAGES_REFUSAL)
            yield _format_sse("token", token_event.model_dump())
            yield _format_sse("done", {})
            return

        user_prompt = build_user_prompt(latest_message, citations)
        try:
            for chunk in self._llm_provider.stream_answer(
                system_prompt=GROUNDED_SYSTEM_PROMPT,
                user_prompt=user_prompt,
            ):
                if chunk:
                    yield _format_sse("token", ChatTokenEvent(text=chunk).model_dump())
        except Exception as exc:
            error_event = ChatErrorEvent(message=f"Unable to generate answer: {exc}")
            yield _format_sse("error", error_event.model_dump())
            return

        yield _format_sse("done", {})
