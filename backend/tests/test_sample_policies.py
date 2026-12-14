import subprocess
from pathlib import Path

import pymupdf

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_POLICIES_DIR = REPO_ROOT / "data" / "sample_policies"


def test_sample_policies_has_three_to_four_text_selectable_pdfs() -> None:
    pdf_files = sorted(SAMPLE_POLICIES_DIR.glob("*.pdf"))
    assert 3 <= len(pdf_files) <= 4

    for pdf_path in pdf_files:
        with pymupdf.open(pdf_path) as doc:  # type: ignore[no-untyped-call]
            assert doc.page_count >= 2, f"{pdf_path.name} should be multi-page"
            full_text = "\n".join(page.get_text("text") for page in doc)
            assert len(full_text.strip()) > 500, f"{pdf_path.name} has too little text"
            assert "Shelly's Indigenous Bistro" in full_text


def test_sample_policies_include_deliberate_time_off_discrepancy() -> None:
    texts_by_file: dict[str, str] = {}
    for pdf_path in sorted(SAMPLE_POLICIES_DIR.glob("*.pdf")):
        with pymupdf.open(pdf_path) as doc:  # type: ignore[no-untyped-call]
            texts_by_file[pdf_path.name] = "\n".join(page.get_text("text") for page in doc)

    docs_with_14_days = [name for name, text in texts_by_file.items() if "14 calendar days" in text]
    docs_with_21_days = [name for name, text in texts_by_file.items() if "21 calendar days" in text]

    assert len(docs_with_14_days) >= 1
    assert len(docs_with_21_days) >= 1
    assert set(docs_with_14_days).isdisjoint(set(docs_with_21_days))


def test_private_policies_folder_is_gitignored() -> None:
    result = subprocess.run(
        ["git", "check-ignore", "data/policies/confidential-handbook.pdf"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0
