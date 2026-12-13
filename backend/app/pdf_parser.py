import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pymupdf


@dataclass(frozen=True)
class RawPassage:
    section_heading: str
    page_number: int
    text: str


@dataclass(frozen=True)
class ParsedPolicyDocument:
    document_title: str
    page_count: int
    passages: list[RawPassage]


@dataclass(frozen=True)
class _LineBlock:
    page_number: int
    text: str
    max_font_size: float
    is_bold: bool


@dataclass
class _SectionBlock:
    heading: str
    lines: list[tuple[int, str]] = field(default_factory=list)


_WHITESPACE_RE = re.compile(r"\s+")
_NUMBERED_HEADING_RE = re.compile(r"^\d+(?:\.\d+)*\.\s+\S")


def _clean_text(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value)
    return _WHITESPACE_RE.sub(" ", normalized).strip()


def _humanize_filename(pdf_path: Path) -> str:
    stem = re.sub(r"^\d+[_-]+", "", pdf_path.stem)
    return stem.replace("_", " ").replace("-", " ").strip().title() or pdf_path.stem


def _extract_lines(doc: pymupdf.Document) -> list[_LineBlock]:
    lines: list[_LineBlock] = []
    for page_idx in range(len(doc)):
        page = doc[page_idx]
        raw_dict: dict[str, Any] = page.get_text("dict")  # type: ignore[no-untyped-call]
        for block in raw_dict.get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                spans = line.get("spans", [])
                if not spans:
                    continue
                parts: list[str] = []
                max_size = 0.0
                bold_chars = 0
                total_chars = 0
                for span in spans:
                    span_text = str(span.get("text", ""))
                    if not span_text.strip():
                        parts.append(span_text)
                        continue
                    parts.append(span_text)
                    size = float(span.get("size", 0.0))
                    if size > max_size:
                        max_size = size
                    flags = int(span.get("flags", 0))
                    font_name = str(span.get("font", "")).lower()
                    is_span_bold = bool(flags & 16) or "bold" in font_name
                    char_len = len(span_text.strip())
                    total_chars += char_len
                    if is_span_bold:
                        bold_chars += char_len
                cleaned = _clean_text("".join(parts))
                if cleaned:
                    lines.append(
                        _LineBlock(
                            page_number=page_idx + 1,
                            text=cleaned,
                            max_font_size=round(max_size, 1),
                            is_bold=total_chars > 0 and (bold_chars / total_chars) >= 0.7,
                        )
                    )
    return lines


def _infer_body_font_size(lines: list[_LineBlock]) -> float:
    size_weights: Counter[float] = Counter()
    for line in lines:
        size_weights[line.max_font_size] += len(line.text)
    if not size_weights:
        return 11.0
    return size_weights.most_common(1)[0][0]


def _split_section_lines(
    section: _SectionBlock,
    *,
    max_chars: int,
    overlap_chars: int,
) -> list[RawPassage]:
    """Split a section's lines into overlapping Policy Passages preserving each passage's page."""
    if not section.lines:
        return []

    full_parts: list[str] = []
    line_starts: list[tuple[int, int]] = []
    cursor = 0
    for page_number, text in section.lines:
        line_starts.append((cursor, page_number))
        full_parts.append(text)
        cursor += len(text) + 1

    full_text = "\n".join(full_parts).strip()
    if not full_text:
        return []

    def _page_for_offset(offset: int) -> int:
        page = line_starts[0][1]
        for start_pos, page_num in line_starts:
            if start_pos <= offset:
                page = page_num
            else:
                break
        return page

    if len(full_text) <= max_chars:
        return [
            RawPassage(
                section_heading=section.heading,
                page_number=line_starts[0][1],
                text=full_text,
            )
        ]

    passages: list[RawPassage] = []
    start = 0
    step_floor = max(1, max_chars - overlap_chars)
    while start < len(full_text):
        end = min(len(full_text), start + max_chars)
        if end < len(full_text):
            split_at = full_text.rfind("\n", start + step_floor // 2, end)
            if split_at == -1:
                split_at = full_text.rfind(". ", start + step_floor // 2, end)
                if split_at != -1:
                    split_at += 1
            if split_at == -1:
                split_at = full_text.rfind(" ", start + step_floor // 2, end)
            if split_at > start:
                end = split_at
        passage_text = full_text[start:end].strip()
        if passage_text:
            passages.append(
                RawPassage(
                    section_heading=section.heading,
                    page_number=_page_for_offset(start),
                    text=passage_text,
                )
            )
        if end >= len(full_text):
            break
        start = max(start + 1, end - overlap_chars)
    return passages


def parse_policy_document(
    pdf_path: Path,
    *,
    max_chars: int = 1200,
    overlap_chars: int = 150,
) -> ParsedPolicyDocument:
    """Parse a digital Policy Document into section-aware Policy Passages."""
    with pymupdf.open(pdf_path) as doc:  # type: ignore[no-untyped-call]
        page_count = len(doc)
        metadata_title = _clean_text(str((doc.metadata or {}).get("title", "")))
        lines = _extract_lines(doc)

    if not lines:
        title = metadata_title or _humanize_filename(pdf_path)
        return ParsedPolicyDocument(
            document_title=title,
            page_count=max(1, page_count),
            passages=[],
        )

    body_size = _infer_body_font_size(lines)
    page_one_lines = [line for line in lines if line.page_number == 1]
    max_page_one_size = max((line.max_font_size for line in page_one_lines), default=body_size)

    title_lines = [
        line
        for line in page_one_lines
        if max_page_one_size >= body_size + 3.0 and line.max_font_size >= max_page_one_size - 0.5
    ]
    document_title = (
        " ".join(line.text for line in title_lines).strip()
        if title_lines
        else (metadata_title or _humanize_filename(pdf_path))
    )
    title_texts = {line.text for line in title_lines}

    sections: list[_SectionBlock] = []
    current_section = _SectionBlock(heading="Overview")

    def _flush_section() -> None:
        if current_section.lines:
            sections.append(current_section)

    for line in lines:
        if line.page_number == 1 and line.text in title_texts:
            continue

        is_section_heading = (
            len(line.text) <= 120
            and (
                line.max_font_size >= body_size + 1.2
                or (line.is_bold and bool(_NUMBERED_HEADING_RE.match(line.text)))
            )
        )

        if is_section_heading:
            _flush_section()
            current_section = _SectionBlock(heading=line.text)
        else:
            current_section.lines.append((line.page_number, line.text))

    _flush_section()

    passages: list[RawPassage] = []
    for section in sections:
        passages.extend(
            _split_section_lines(
                section,
                max_chars=max_chars,
                overlap_chars=overlap_chars,
            )
        )

    return ParsedPolicyDocument(
        document_title=document_title,
        page_count=max(1, page_count),
        passages=passages,
    )
