import argparse
import json
import re
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field
from qdrant_client import QdrantClient

from app.chat import ChatService
from app.config import REPO_ROOT, Settings
from app.models import ChatMessage, ChatRequest, Citation
from app.providers import GeminiProvider, LLMProvider, SparseBM25Encoder, SparseEncoder
from app.qdrant_store import PolicyVectorStore

DEFAULT_DATASET_PATH = REPO_ROOT / "eval" / "golden_dataset.json"

EvalCategory = Literal["lookup", "exact_term", "conflict", "unanswerable"]

_CITATION_INDEX_RE = re.compile(r"\[(\d+)\]")
_REFUSAL_RE = re.compile(
    r"\b("
    r"do(?:es)?\s+not\s+(?:cover|contain|mention|address|specify|include)"
    r"|don't\s+(?:cover|contain|mention|address|specify|include)"
    r"|doesn't\s+(?:cover|contain|mention|address|specify|include)"
    r"|not\s+(?:covered|mentioned|addressed|specified|included|found)"
    r"|no\s+(?:information|policy|policies|relevant\s+policy)"
    r"|(?:could|can)\s*not\s+(?:find|answer)"
    r"|couldn't\s+find|can't\s+(?:find|answer)"
    r"|unable\s+to\s+(?:find|answer)"
    r")\b",
    re.IGNORECASE,
)


class EvalCase(BaseModel):
    id: str = Field(min_length=1)
    category: EvalCategory
    question: str = Field(min_length=1)
    expected_document_ids: list[str] = Field(default_factory=list)
    expect_refusal: bool = False


class EvalThresholds(BaseModel):
    min_retrieval_hit_rate: float = Field(default=0.8, ge=0.0, le=1.0)
    min_citation_accuracy: float = Field(default=0.8, ge=0.0, le=1.0)
    min_refusal_accuracy: float = Field(default=0.8, ge=0.0, le=1.0)


class EvalCaseResult(BaseModel):
    case: EvalCase
    retrieved_document_ids: list[str]
    cited_document_ids: list[str]
    answer: str
    retrieval_hit: bool | None = None
    citation_hit: bool | None = None
    refusal_hit: bool | None = None
    error: str | None = None

    @property
    def passed(self) -> bool:
        if self.error is not None:
            return False
        if self.case.expect_refusal:
            return bool(self.refusal_hit)
        return bool(self.retrieval_hit) and bool(self.citation_hit)

    def format_detail(self) -> str:
        if self.error is not None:
            return f"error={self.error}"
        if self.case.expect_refusal:
            return f"refusal={'yes' if self.refusal_hit else 'no'}"
        return (
            f"retrieval={'hit' if self.retrieval_hit else 'miss'}, "
            f"citation={'hit' if self.citation_hit else 'miss'}"
        )


class EvalSummary(BaseModel):
    results: list[EvalCaseResult]
    answerable_total: int
    retrieval_hits: int
    citation_hits: int
    refusal_total: int
    refusal_hits: int

    @property
    def retrieval_hit_rate(self) -> float:
        return self.retrieval_hits / self.answerable_total if self.answerable_total else 1.0

    @property
    def citation_accuracy(self) -> float:
        return self.citation_hits / self.answerable_total if self.answerable_total else 1.0

    @property
    def refusal_accuracy(self) -> float:
        return self.refusal_hits / self.refusal_total if self.refusal_total else 1.0

    def meets_thresholds(self, thresholds: EvalThresholds) -> bool:
        return (
            self.retrieval_hit_rate >= thresholds.min_retrieval_hit_rate
            and self.citation_accuracy >= thresholds.min_citation_accuracy
            and self.refusal_accuracy >= thresholds.min_refusal_accuracy
        )


def load_golden_dataset(dataset_path: Path) -> list[EvalCase]:
    raw_data = json.loads(dataset_path.read_text(encoding="utf-8"))
    if not isinstance(raw_data, list):
        raise ValueError(f"Golden dataset at {dataset_path} must be a JSON array.")
    return [EvalCase.model_validate(item) for item in raw_data]


def is_refusal_answer(answer: str) -> bool:
    return bool(_REFUSAL_RE.search(answer))


def _consume_chat_stream(
    chat_service: ChatService,
    question: str,
) -> tuple[list[Citation], str, str | None]:
    request = ChatRequest(messages=[ChatMessage(role="user", content=question)])
    citations: list[Citation] = []
    answer_chunks: list[str] = []
    error_message: str | None = None

    for raw_event in chat_service.stream_chat(request):
        event_name = ""
        data_lines: list[str] = []
        for line in raw_event.strip().splitlines():
            if line.startswith("event:"):
                event_name = line.removeprefix("event:").strip()
            elif line.startswith("data:"):
                data_lines.append(line.removeprefix("data:").strip())
        if not data_lines:
            continue
        payload: dict[str, Any] = json.loads("\n".join(data_lines))
        if event_name == "meta":
            citations = [Citation.model_validate(item) for item in payload.get("citations", [])]
        elif event_name == "token":
            text = payload.get("text")
            if isinstance(text, str):
                answer_chunks.append(text)
        elif event_name == "error":
            message = payload.get("message")
            error_message = str(message) if message is not None else "Unknown chat stream error"

    return citations, "".join(answer_chunks).strip(), error_message


def evaluate_case(chat_service: ChatService, case: EvalCase) -> EvalCaseResult:
    citations, answer, error = _consume_chat_stream(chat_service, case.question)
    retrieved_document_ids = list(dict.fromkeys(c.document_id for c in citations))
    citation_by_index = {c.index: c for c in citations}
    cited_indices = [int(match) for match in _CITATION_INDEX_RE.findall(answer)]
    cited_document_ids = list(
        dict.fromkeys(
            citation_by_index[idx].document_id for idx in cited_indices if idx in citation_by_index
        )
    )

    if error is not None:
        return EvalCaseResult(
            case=case,
            retrieved_document_ids=retrieved_document_ids,
            cited_document_ids=cited_document_ids,
            answer=answer,
            retrieval_hit=False if not case.expect_refusal else None,
            citation_hit=False if not case.expect_refusal else None,
            refusal_hit=False if case.expect_refusal else None,
            error=error,
        )

    if case.expect_refusal:
        return EvalCaseResult(
            case=case,
            retrieved_document_ids=retrieved_document_ids,
            cited_document_ids=cited_document_ids,
            answer=answer,
            refusal_hit=is_refusal_answer(answer),
        )

    expected = set(case.expected_document_ids)
    return EvalCaseResult(
        case=case,
        retrieved_document_ids=retrieved_document_ids,
        cited_document_ids=cited_document_ids,
        answer=answer,
        retrieval_hit=expected.issubset(set(retrieved_document_ids)),
        citation_hit=expected.issubset(set(cited_document_ids)),
    )


def run_evaluation(
    cases: Sequence[EvalCase],
    *,
    chat_service: ChatService,
) -> EvalSummary:
    results = [evaluate_case(chat_service, case) for case in cases]
    answerable = [r for r in results if not r.case.expect_refusal]
    unanswerable = [r for r in results if r.case.expect_refusal]
    return EvalSummary(
        results=results,
        answerable_total=len(answerable),
        retrieval_hits=sum(1 for r in answerable if r.retrieval_hit),
        citation_hits=sum(1 for r in answerable if r.citation_hit),
        refusal_total=len(unanswerable),
        refusal_hits=sum(1 for r in unanswerable if r.refusal_hit),
    )


def format_report(summary: EvalSummary, thresholds: EvalThresholds) -> str:
    lines: list[str] = ["RAG Evaluation Results", "=" * 72]
    for result in summary.results:
        status = "PASS" if result.passed else "FAIL"
        lines.append(
            f"[{status}] {result.case.id:<32} ({result.case.category:<12}) {result.format_detail()}"
        )

    lines.append("")
    lines.append("Summary Metrics")
    lines.append("-" * 72)
    lines.append(f"{'Metric':<26} {'Score':<20} {'Threshold':<12} {'Status'}")
    lines.append("-" * 72)

    rows = [
        (
            "Retrieval Hit-Rate",
            summary.retrieval_hit_rate,
            summary.retrieval_hits,
            summary.answerable_total,
            thresholds.min_retrieval_hit_rate,
        ),
        (
            "Citation Accuracy",
            summary.citation_accuracy,
            summary.citation_hits,
            summary.answerable_total,
            thresholds.min_citation_accuracy,
        ),
        (
            "Refusal Accuracy",
            summary.refusal_accuracy,
            summary.refusal_hits,
            summary.refusal_total,
            thresholds.min_refusal_accuracy,
        ),
    ]
    for label, rate, hits, total, minimum in rows:
        score_str = f"{rate * 100:5.1f}% ({hits}/{total})"
        threshold_str = f">= {minimum * 100:5.1f}%"
        row_status = "PASS" if rate >= minimum else "FAIL"
        lines.append(f"{label:<26} {score_str:<20} {threshold_str:<12} {row_status}")

    lines.append("-" * 72)
    overall = "PASS" if summary.meets_thresholds(thresholds) else "FAIL"
    lines.append(f"Overall: {overall}")
    return "\n".join(lines)


def _build_parser() -> argparse.ArgumentParser:
    defaults = EvalThresholds()
    parser = argparse.ArgumentParser(
        description=(
            "Run the RAG evaluation harness against indexed Policy Documents and report "
            "retrieval hit-rate, expected Policy Document Citation accuracy, and refusal accuracy."
        )
    )
    parser.add_argument(
        "--dataset",
        type=Path,
        default=DEFAULT_DATASET_PATH,
        help="Path to the golden Q&A dataset JSON file.",
    )
    parser.add_argument(
        "--min-retrieval-hit-rate",
        type=float,
        default=defaults.min_retrieval_hit_rate,
        help=(
            "Minimum acceptable retrieval hit-rate in [0.0, 1.0] "
            f"(default: {defaults.min_retrieval_hit_rate})."
        ),
    )
    parser.add_argument(
        "--min-citation-accuracy",
        type=float,
        default=defaults.min_citation_accuracy,
        help=(
            "Minimum acceptable expected Policy Document Citation accuracy in [0.0, 1.0] "
            f"(default: {defaults.min_citation_accuracy})."
        ),
    )
    parser.add_argument(
        "--min-refusal-accuracy",
        type=float,
        default=defaults.min_refusal_accuracy,
        help=(
            "Minimum acceptable refusal accuracy in [0.0, 1.0] "
            f"(default: {defaults.min_refusal_accuracy})."
        ),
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
    thresholds = EvalThresholds(
        min_retrieval_hit_rate=args.min_retrieval_hit_rate,
        min_citation_accuracy=args.min_citation_accuracy,
        min_refusal_accuracy=args.min_refusal_accuracy,
    )

    cases = load_golden_dataset(args.dataset)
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
    chat_service = ChatService(
        settings=app_settings,
        store=store,
        llm_provider=provider,
        sparse_encoder=sparse,
    )

    summary = run_evaluation(cases, chat_service=chat_service)
    print(format_report(summary, thresholds))
    return 0 if summary.meets_thresholds(thresholds) else 1


if __name__ == "__main__":
    raise SystemExit(run_cli(sys.argv[1:]))
