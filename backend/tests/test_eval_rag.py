import json
from pathlib import Path
from typing import Any

import pytest
from qdrant_client import QdrantClient

from app.config import REPO_ROOT, Settings
from app.eval_rag import DEFAULT_DATASET_PATH, load_golden_dataset, run_cli
from app.ingest import run_cli as run_ingest_cli
from app.ingestion import derive_document_id
from tests.fakes import FakeLLMProvider, write_sample_policy_document

SAMPLE_POLICIES_DIR = REPO_ROOT / "data" / "sample_policies"

STANDARD_POLICY_DOCS: list[tuple[str, str]] = [
    (
        "01_handbook.pdf",
        """
        <h1>Employee Handbook</h1>
        <h2>1. Probationary Period</h2>
        <p>All new hires complete a 90-day probationary period with a 45-day check-in.</p>
        """,
    ),
    (
        "02_safety.pdf",
        """
        <h1>Kitchen Safety Standards</h1>
        <h2>1. Sanitizer Buckets</h2>
        <p>Prep stations use quaternary ammonium sanitizer tested to 200 ppm.</p>
        """,
    ),
]

STANDARD_CASES: list[dict[str, Any]] = [
    {
        "id": "q1_probation",
        "category": "lookup",
        "question": "How long is the probationary period?",
        "expected_document_ids": ["01_handbook"],
        "expect_refusal": False,
    },
    {
        "id": "q2_sanitizer",
        "category": "exact_term",
        "question": "What ppm is required for quaternary ammonium sanitizer?",
        "expected_document_ids": ["02_safety"],
        "expect_refusal": False,
    },
    {
        "id": "q3_unanswerable",
        "category": "unanswerable",
        "question": "What is the tuition reimbursement policy for culinary school?",
        "expected_document_ids": [],
        "expect_refusal": True,
    },
]


def _setup_indexed_policies(
    tmp_path: Path,
    documents: list[tuple[str, str]],
    provider: FakeLLMProvider,
    capsys: pytest.CaptureFixture[str],
    qdrant: QdrantClient | None = None,
) -> tuple[Settings, QdrantClient]:
    policies_dir = tmp_path / "policies"
    policies_dir.mkdir(exist_ok=True)
    for filename, html_body in documents:
        write_sample_policy_document(policies_dir / filename, html_body)

    client = qdrant or QdrantClient(":memory:")
    settings = Settings(policies_dir=policies_dir)
    assert run_ingest_cli([], settings=settings, qdrant_client=client, llm_provider=provider) == 0
    capsys.readouterr()
    return settings, client


def test_committed_golden_dataset_covers_synthetic_policy_documents_and_refusals() -> None:
    cases = load_golden_dataset(DEFAULT_DATASET_PATH)

    assert 10 <= len(cases) <= 15

    sample_document_ids = {
        derive_document_id(path.name) for path in sorted(SAMPLE_POLICIES_DIR.glob("*.pdf"))
    }
    assert len(sample_document_ids) == 4

    answerable = [case for case in cases if not case.expect_refusal]
    unanswerable = [case for case in cases if case.expect_refusal]
    exact_term = [case for case in answerable if case.category == "exact_term"]

    assert len(unanswerable) >= 3
    assert len(exact_term) >= 3

    referenced_document_ids: set[str] = set()
    for case in answerable:
        assert case.expected_document_ids, f"{case.id} must list expected_document_ids"
        for doc_id in case.expected_document_ids:
            assert doc_id in sample_document_ids, f"{case.id} references unknown {doc_id}"
            referenced_document_ids.add(doc_id)

    for case in unanswerable:
        assert case.expected_document_ids == [], f"Refusal case {case.id} expects no documents"

    assert referenced_document_ids == sample_document_ids


def test_cli_eval_reports_summary_metrics_and_exits_zero_when_thresholds_pass(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    dataset_path = tmp_path / "golden.json"
    dataset_path.write_text(json.dumps(STANDARD_CASES), encoding="utf-8")

    def answer_factory(_system_prompt: str, user_prompt: str) -> list[str]:
        question_line = user_prompt.splitlines()[0].lower()
        if "tuition reimbursement" in question_line:
            return [
                "The indexed Policy Documents do not cover tuition reimbursement. "
                "Please confirm with the General Manager."
            ]
        return ["According to the Policy Document, this rule is defined in passage [1]."]

    provider = FakeLLMProvider(answer_factory=answer_factory)
    settings, qdrant = _setup_indexed_policies(tmp_path, STANDARD_POLICY_DOCS, provider, capsys)

    exit_code = run_cli(
        [
            "--dataset",
            str(dataset_path),
            "--min-retrieval-hit-rate",
            "1.0",
            "--min-citation-accuracy",
            "1.0",
            "--min-refusal-accuracy",
            "1.0",
        ],
        settings=settings,
        qdrant_client=qdrant,
        llm_provider=provider,
    )

    captured = capsys.readouterr().out
    assert exit_code == 0
    assert "Retrieval Hit-Rate" in captured
    assert "Citation Accuracy" in captured
    assert "Refusal Accuracy" in captured
    assert "100.0% (2/2)" in captured
    assert "100.0% (1/1)" in captured


def test_cli_eval_exits_nonzero_when_metrics_fall_below_thresholds(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    dataset_path = tmp_path / "golden.json"
    dataset_path.write_text(json.dumps(STANDARD_CASES), encoding="utf-8")

    def answer_factory(_system_prompt: str, user_prompt: str) -> list[str]:
        question_line = user_prompt.splitlines()[0].lower()
        if "probationary period" in question_line:
            return ["New hires complete a 90-day probationary period [1]."]
        if "quaternary ammonium" in question_line:
            return ["Sanitizer buckets must be tested to 200 ppm."]
        return ["Staff receive $1,000 per year for culinary school tuition."]

    provider = FakeLLMProvider(answer_factory=answer_factory)
    settings, qdrant = _setup_indexed_policies(tmp_path, STANDARD_POLICY_DOCS, provider, capsys)

    fail_code = run_cli(
        ["--dataset", str(dataset_path)],
        settings=settings,
        qdrant_client=qdrant,
        llm_provider=provider,
    )
    fail_out = capsys.readouterr().out
    assert fail_code == 1
    assert "100.0% (2/2)" in fail_out
    assert "50.0% (1/2)" in fail_out
    assert "0.0% (0/1)" in fail_out
    assert "Overall: FAIL" in fail_out

    pass_code = run_cli(
        [
            "--dataset",
            str(dataset_path),
            "--min-retrieval-hit-rate",
            "1.0",
            "--min-citation-accuracy",
            "0.5",
            "--min-refusal-accuracy",
            "0.0",
        ],
        settings=settings,
        qdrant_client=qdrant,
        llm_provider=provider,
    )
    pass_out = capsys.readouterr().out
    assert pass_code == 0
    assert "Overall: PASS" in pass_out


def test_cli_eval_requires_all_expected_policy_documents_cited_and_ignores_invalid_citation_indices(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    conflict_docs = [
        (
            "01_handbook.pdf",
            """
            <h1>Employee Handbook</h1>
            <h2>1. Planned Time-Off</h2>
            <p>Submit written vacation requests at least 14 calendar days in advance.</p>
            """,
        ),
        (
            "02_scheduling.pdf",
            """
            <h1>Scheduling Policy</h1>
            <h2>1. Planned Time-Off</h2>
            <p>Submit planned vacation requests at least 21 calendar days in advance.</p>
            """,
        ),
    ]
    dataset_path = tmp_path / "conflict.json"
    dataset_path.write_text(
        json.dumps(
            [
                {
                    "id": "q_conflict_partial",
                    "category": "conflict",
                    "question": "How many calendar days in advance are vacation requests due?",
                    "expected_document_ids": ["01_handbook", "02_scheduling"],
                    "expect_refusal": False,
                }
            ]
        ),
        encoding="utf-8",
    )

    settings, qdrant = _setup_indexed_policies(
        tmp_path, conflict_docs, FakeLLMProvider(), capsys
    )

    partial_provider = FakeLLMProvider(
        answer_factory=lambda _s, _u: [
            "Requests require 14 days [1], and another rule says 21 days [99]."
        ]
    )
    fail_code = run_cli(
        [
            "--dataset",
            str(dataset_path),
            "--min-retrieval-hit-rate",
            "1.0",
            "--min-citation-accuracy",
            "1.0",
            "--min-refusal-accuracy",
            "0.0",
        ],
        settings=settings,
        qdrant_client=qdrant,
        llm_provider=partial_provider,
    )
    fail_out = capsys.readouterr().out
    assert fail_code == 1
    assert "retrieval=hit, citation=miss" in fail_out

    full_provider = FakeLLMProvider(
        answer_factory=lambda _s, _u: [
            "Employee Handbook requires 14 days [1], while Scheduling Policy requires 21 days [2]."
        ]
    )
    pass_code = run_cli(
        [
            "--dataset",
            str(dataset_path),
            "--min-retrieval-hit-rate",
            "1.0",
            "--min-citation-accuracy",
            "1.0",
            "--min-refusal-accuracy",
            "0.0",
        ],
        settings=settings,
        qdrant_client=qdrant,
        llm_provider=full_provider,
    )
    pass_out = capsys.readouterr().out
    assert pass_code == 0
    assert "retrieval=hit, citation=hit" in pass_out


def test_cli_eval_handles_empty_index_refusal_and_provider_errors(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    dataset_path = tmp_path / "refusal_only.json"
    dataset_path.write_text(
        json.dumps(
            [
                {
                    "id": "q_unanswerable",
                    "category": "unanswerable",
                    "question": "What is the remote work stipend?",
                    "expected_document_ids": [],
                    "expect_refusal": True,
                }
            ]
        ),
        encoding="utf-8",
    )

    qdrant = QdrantClient(":memory:")
    settings = Settings(policies_dir=tmp_path)
    provider = FakeLLMProvider()

    empty_code = run_cli(
        [
            "--dataset",
            str(dataset_path),
            "--min-retrieval-hit-rate",
            "0.0",
            "--min-citation-accuracy",
            "0.0",
            "--min-refusal-accuracy",
            "1.0",
        ],
        settings=settings,
        qdrant_client=qdrant,
        llm_provider=provider,
    )
    empty_out = capsys.readouterr().out
    assert empty_code == 0
    assert "100.0% (1/1)" in empty_out

    settings_with_doc, qdrant = _setup_indexed_policies(
        tmp_path,
        [
            (
                "01_handbook.pdf",
                "<h1>Employee Handbook</h1><h2>1. Welcome</h2><p>Welcome to the bistro.</p>",
            )
        ],
        provider,
        capsys,
        qdrant=qdrant,
    )

    def failing_factory(_s: str, _u: str) -> list[str]:
        raise RuntimeError("Upstream provider error")

    failing_provider = FakeLLMProvider(answer_factory=failing_factory)
    error_code = run_cli(
        [
            "--dataset",
            str(dataset_path),
            "--min-retrieval-hit-rate",
            "0.0",
            "--min-citation-accuracy",
            "0.0",
            "--min-refusal-accuracy",
            "1.0",
        ],
        settings=settings_with_doc,
        qdrant_client=qdrant,
        llm_provider=failing_provider,
    )
    error_out = capsys.readouterr().out
    assert error_code == 1
    assert "0.0% (0/1)" in error_out
    assert "error=Unable to generate answer: Upstream provider error" in error_out
