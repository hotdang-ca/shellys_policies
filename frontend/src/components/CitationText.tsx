import { Fragment } from "react";

import type { Citation } from "../api/chat";

interface CitationTextProps {
  text: string;
  citations: Citation[];
  highlightedCitationIndex: number | null;
  onSelectCitation: (index: number) => void;
}

interface TextSegment {
  key: string;
  content: string;
  citationIndex: number | null;
}

const CITATION_TOKEN_RE = /(\[\d+\])/g;
const CITATION_INDEX_RE = /^\[(\d+)\]$/;

function tokenizeParagraph(
  paragraph: string,
  paragraphOffset: number,
  validIndices: Set<number>,
): TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const part of paragraph.split(CITATION_TOKEN_RE)) {
    if (!part) {
      continue;
    }
    const match = CITATION_INDEX_RE.exec(part);
    const citationIndex =
      match && validIndices.has(Number(match[1])) ? Number(match[1]) : null;
    segments.push({
      key: `${paragraphOffset}:${cursor}`,
      content: part,
      citationIndex,
    });
    cursor += part.length;
  }
  return segments;
}

export function CitationText({
  text,
  citations,
  highlightedCitationIndex,
  onSelectCitation,
}: CitationTextProps) {
  const validIndices = new Set(citations.map((citation) => citation.index));
  const rawParagraphs = text.split(/\n{2,}/);
  let runningOffset = 0;
  const paragraphs = rawParagraphs.map((paragraph) => {
    const offset = runningOffset;
    runningOffset += paragraph.length + 2;
    return {
      key: `p-${offset}`,
      segments: tokenizeParagraph(paragraph, offset, validIndices),
    };
  });

  return (
    <div className="space-y-3 text-base leading-relaxed text-cedar-950">
      {paragraphs.map((paragraph) => (
        <p key={paragraph.key} className="whitespace-pre-line">
          {paragraph.segments.map((segment) => {
            if (segment.citationIndex !== null) {
              const index = segment.citationIndex;
              const isHighlighted = highlightedCitationIndex === index;
              return (
                <button
                  key={segment.key}
                  type="button"
                  aria-label={`View Citation ${index}`}
                  onClick={() => onSelectCitation(index)}
                  className={`mx-0.5 inline-flex items-center rounded-md border px-1.5 py-0.5 align-baseline text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 ${
                    isHighlighted
                      ? "border-terracotta-600 bg-terracotta-600 text-cream"
                      : "border-terracotta-200 bg-terracotta-50 text-terracotta-700 hover:border-terracotta-600 hover:bg-terracotta-600 hover:text-cream"
                  }`}
                >
                  [{index}]
                </button>
              );
            }
            return <Fragment key={segment.key}>{segment.content}</Fragment>;
          })}
        </p>
      ))}
    </div>
  );
}
