import json
from collections.abc import Iterator

from app.config import Settings
from app.models import (
    ChatErrorEvent,
    ChatMessage,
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
    "factual claim supported by a Policy Passage. Only cite Policy Passages that directly "
    "support a claim and ignore tangentially related or redundant Policy Passages. Only cite "
    "numbers that appear in the provided Policy Passages.\n"
    "3. If the provided Policy Passages do not contain enough information to answer the "
    "question, explicitly refuse by stating that the indexed Policy Documents do not "
    "cover that topic and advise the staff member to confirm with management. Do not "
    "fabricate policy guidance.\n"
    "4. If two Policy Passages from different Policy Documents state conflicting rules, "
    "cite both Policy Passages (for example, [1] and [2]) and explicitly flag the "
    "conflict for management confirmation.\n"
    "5. Keep answers clear, concise, and practical for busy restaurant staff."
)

CONTEXTUALIZE_SYSTEM_PROMPT = (
    "You rewrite follow-up workplace policy questions into clear, standalone search queries "
    "for Shelly's Indigenous Bistro Policy Documents.\n"
    "Given the prior conversation and the latest user message, return ONLY the rewritten "
    "standalone search query as a single concise sentence with no preamble, quotes, or "
    "explanation. If the latest message is already self-contained, return it unchanged."
)

NO_PASSAGES_REFUSAL = (
    "I could not find any relevant Policy Passages in the indexed Policy Documents to answer "
    "that question. Because the indexed Policy Documents do not cover this topic, please confirm "
    "with the General Manager or Shift Supervisor."
)


def _format_sse(event: str, payload: dict[str, object]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n"


def build_contextualize_prompt(
    prior_messages: list[ChatMessage],
    latest_question: str,
) -> str:
    history_lines = [
        f"{'Staff' if msg.role == 'user' else 'Assistant'}: {msg.content.strip()}"
        for msg in prior_messages[-6:]
    ]
    history_block = "\n".join(history_lines)
    return (
        f"Conversation history:\n{history_block}\n\n"
        f"Latest follow-up question: {latest_question}\n\n"
        "Standalone search query:"
    )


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
        prior_messages = request.messages[:-1]
        try:
            if prior_messages:
                contextualize_prompt = build_contextualize_prompt(prior_messages, latest_message)
                rewritten = self._llm_provider.contextualize_query(
                    system_prompt=CONTEXTUALIZE_SYSTEM_PROMPT,
                    user_prompt=contextualize_prompt,
                ).strip()
                search_query = rewritten or latest_message
            else:
                search_query = latest_message

            dense_vector = self._llm_provider.embed_query(search_query)
            sparse_vector = self._sparse_encoder.encode_query(search_query)
            citations = self._store.search_hybrid(
                dense_vector=dense_vector,
                sparse_vector=sparse_vector,
                limit=self._settings.retrieval_top_k,
                document_ids=request.document_ids,
            )
        except Exception as exc:
            error_event = ChatErrorEvent(message=f"Unable to retrieve Policy Passages: {exc}")
            yield _format_sse("error", error_event.model_dump())
            return

        meta_event = ChatMetaEvent(query=search_query, citations=citations)
        yield _format_sse("meta", meta_event.model_dump())

        if not citations:
            token_event = ChatTokenEvent(text=NO_PASSAGES_REFUSAL)
            yield _format_sse("token", token_event.model_dump())
            yield _format_sse("done", {})
            return

        user_prompt = build_user_prompt(search_query, citations)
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
