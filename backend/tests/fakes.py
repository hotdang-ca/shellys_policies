import hashlib
import json
import math
import re
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pymupdf

_WORD_RE = re.compile(r"[a-z0-9]+")


def parse_sse(raw_body: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    for block in raw_body.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.removeprefix("event:").strip()
            elif line.startswith("data:"):
                data_lines.append(line.removeprefix("data:").strip())
        if data_lines:
            events.append((event_name, json.loads("\n".join(data_lines))))
    return events


def write_sample_policy_document(path: Path, html_body: str) -> None:
    css = """
    body { font-family: sans-serif; font-size: 11pt; line-height: 1.5; }
    h1 { font-size: 18pt; }
    h2 { font-size: 13pt; }
    """
    fitz: Any = pymupdf
    story = fitz.Story(html=f"<html><body>{html_body}</body></html>", user_css=css)
    writer = fitz.DocumentWriter(str(path))
    mediabox = fitz.paper_rect("letter")
    content_rect = mediabox + (54, 54, -54, -54)
    more = True
    while more:
        device = writer.begin_page(mediabox)
        more, _ = story.place(content_rect)
        story.draw(device)
        writer.end_page()
    writer.close()


class FakeLLMProvider:
    """Deterministic offline LLM & Embedding provider for backend integration tests."""

    def __init__(
        self,
        *,
        embedding_dim: int = 64,
        answer_factory: Callable[[str, str], list[str]] | None = None,
        contextualize_factory: Callable[[str, str], str] | None = None,
    ) -> None:
        self.embedding_dim = embedding_dim
        self._answer_factory = answer_factory
        self._contextualize_factory = contextualize_factory
        self.last_system_prompt: str | None = None
        self.last_user_prompt: str | None = None
        self.contextualize_calls: list[tuple[str, str]] = []
        self.embedded_queries: list[str] = []

    def _embed_one(self, text: str) -> list[float]:
        vec = [0.0] * self.embedding_dim
        tokens = _WORD_RE.findall(text.lower())
        if not tokens:
            vec[0] = 1.0
            return vec
        for token in tokens:
            digest = hashlib.sha256(token.encode("utf-8")).digest()
            bucket = int.from_bytes(digest[:2], "big") % self.embedding_dim
            sign = 1.0 if digest[2] % 2 == 0 else -1.0
            vec[bucket] += sign
        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0.0:
            vec[0] = 1.0
            return vec
        return [v / norm for v in vec]

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [self._embed_one(text) for text in texts]

    def embed_query(self, query: str) -> list[float]:
        self.embedded_queries.append(query)
        return self._embed_one(query)

    def contextualize_query(self, *, system_prompt: str, user_prompt: str) -> str:
        self.contextualize_calls.append((system_prompt, user_prompt))
        if self._contextualize_factory is not None:
            return self._contextualize_factory(system_prompt, user_prompt)
        return user_prompt

    def stream_answer(self, *, system_prompt: str, user_prompt: str) -> Iterator[str]:
        self.last_system_prompt = system_prompt
        self.last_user_prompt = user_prompt
        if self._answer_factory is not None:
            yield from self._answer_factory(system_prompt, user_prompt)
            return
        yield "According to the indexed Policy Documents, "
        yield "staff must follow the cited guidance [1]."
