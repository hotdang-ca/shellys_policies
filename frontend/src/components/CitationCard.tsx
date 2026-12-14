import type { Citation } from "../api/chat";
import { getPolicyDocumentUrl } from "../api/chat";

interface CitationCardProps {
  citation: Citation;
  idPrefix?: string;
  isExpanded: boolean;
  isHighlighted: boolean;
  onToggle: (index: number, nextOpen: boolean) => void;
}

export function getCitationCardId(index: number, idPrefix?: string): string {
  return idPrefix
    ? `${idPrefix}-citation-card-${index}`
    : `citation-card-${index}`;
}

export function CitationCard({
  citation,
  idPrefix,
  isExpanded,
  isHighlighted,
  onToggle,
}: CitationCardProps) {
  const cardId = getCitationCardId(citation.index, idPrefix);

  return (
    <details
      id={cardId}
      data-testid={`citation-card-${citation.index}`}
      data-highlighted={isHighlighted ? "true" : undefined}
      open={isExpanded}
      onToggle={(event) => {
        onToggle(citation.index, event.currentTarget.open);
      }}
      className={`citation-card rounded-xl border bg-cream transition ${
        isHighlighted
          ? "border-terracotta-600 ring-2 ring-terracotta-200"
          : "border-linen hover:border-cedar-200"
      }`}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm text-cedar-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600">
        <span
          className="citation-chevron inline-block shrink-0 text-xs text-cedar-500"
          aria-hidden="true"
        >
          &#9656;
        </span>
        <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border border-terracotta-200 bg-terracotta-50 px-1.5 text-xs font-semibold text-terracotta-700">
          [{citation.index}]
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-semibold text-cedar-950">
            {citation.document_title}
          </span>
          <span className="mx-1.5 text-cedar-500" aria-hidden="true">
            &bull;
          </span>
          <span className="text-cedar-700">{citation.section_heading}</span>
        </span>
        <span className="shrink-0 rounded-full border border-linen bg-parchment px-2.5 py-0.5 text-xs font-medium text-cedar-700">
          Page {citation.page_number}
        </span>
      </summary>

      <div className="border-t border-linen bg-parchment/40 px-4 py-3.5 text-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-cedar-500">
          Quoted Policy Passage
        </p>
        <blockquote className="mt-2 border-l-2 border-terracotta-200 pl-3 text-sm leading-relaxed text-cedar-900">
          {citation.text}
        </blockquote>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-cedar-500">
          <span>{citation.filename}</span>
          <a
            href={getPolicyDocumentUrl(citation.filename)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-cedar-200 bg-cream px-3 py-1 font-medium text-terracotta-700 transition hover:border-terracotta-600 hover:bg-terracotta-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
          >
            Open Policy Document
          </a>
        </div>
      </div>
    </details>
  );
}
