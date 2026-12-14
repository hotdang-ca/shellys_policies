import { useEffect, useId, useRef, useState } from "react";

import type { PolicyDocumentSummary } from "../api/policies";

interface PolicyFilterBarProps {
  documents: PolicyDocumentSummary[];
  selectedDocumentIds: string[];
  errorMessage?: string | null;
  disabled?: boolean;
  onToggleDocument: (documentId: string) => void;
  onClearFilters: () => void;
}

export function PolicyFilterBar({
  documents,
  selectedDocumentIds,
  errorMessage = null,
  disabled = false,
  onToggleDocument,
  onClearFilters,
}: PolicyFilterBarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();
  const checkboxPrefix = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const selectedSet = new Set(selectedDocumentIds);
  const selectedDocuments = documents.filter((doc) =>
    selectedSet.has(doc.document_id),
  );
  const hasActiveFilter = selectedDocuments.length > 0;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className="mb-3 flex flex-col gap-2.5 border-b border-linen pb-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-cedar-500">
          Scope
        </span>

        {!hasActiveFilter && (
          <span className="inline-flex items-center rounded-full border border-sage-200 bg-sage-50 px-3 py-1 text-xs font-medium text-sage-800">
            All Policies
          </span>
        )}

        {selectedDocuments.map((doc) => (
          <button
            key={doc.document_id}
            type="button"
            disabled={disabled}
            aria-label={`Remove ${doc.document_title} filter`}
            onClick={() => onToggleDocument(doc.document_id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-terracotta-200 bg-terracotta-50 px-3 py-1 text-xs font-medium text-terracotta-700 transition hover:border-terracotta-600 hover:bg-terracotta-600 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{doc.document_title}</span>
            <span aria-hidden="true" className="text-sm leading-none">
              &times;
            </span>
          </button>
        ))}

        {hasActiveFilter && (
          <button
            type="button"
            disabled={disabled}
            onClick={onClearFilters}
            className="rounded-full px-2.5 py-1 text-xs font-semibold text-cedar-700 underline decoration-cedar-200 underline-offset-2 transition hover:text-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Clear filters
          </button>
        )}

        {errorMessage && (
          <span
            role="alert"
            className="ml-auto text-xs font-medium text-terracotta-700"
          >
            {errorMessage}
          </span>
        )}

        {documents.length > 0 && (
          <button
            ref={triggerRef}
            type="button"
            disabled={disabled}
            aria-expanded={isOpen}
            aria-controls={panelId}
            onClick={() => setIsOpen((prev) => !prev)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-cedar-200 bg-cream px-3 py-1 text-xs font-semibold text-cedar-700 transition hover:border-terracotta-600 hover:text-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>
              Filter Policy Documents
              {hasActiveFilter ? ` (${selectedDocuments.length})` : ""}
            </span>
            <span aria-hidden="true" className="text-[10px]">
              {isOpen ? "▲" : "▼"}
            </span>
          </button>
        )}
      </div>

      {isOpen && documents.length > 0 && (
        <div
          id={panelId}
          className="rounded-xl border border-cedar-200 bg-cream p-3 shadow-xs"
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">
              Select Policy Documents to search
            </legend>
            <div className="flex items-center justify-between gap-2 pb-1">
              <p className="text-xs font-medium text-cedar-700">
                Choose one or more Policy Documents to narrow retrieval:
              </p>
              {hasActiveFilter && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onClearFilters}
                  className="text-xs font-semibold text-terracotta-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  All Policies
                </button>
              )}
            </div>

            <div className="grid gap-1.5 sm:grid-cols-2">
              {documents.map((doc) => {
                const checkboxId = `${checkboxPrefix}-${doc.document_id}`;
                const isChecked = selectedSet.has(doc.document_id);
                return (
                  <label
                    key={doc.document_id}
                    htmlFor={checkboxId}
                    className={`policy-filter-checkbox flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${
                      isChecked
                        ? "border-terracotta-200 bg-terracotta-50/70 text-cedar-950"
                        : "border-linen bg-parchment/40 text-cedar-900 hover:border-cedar-200"
                    }`}
                  >
                    <input
                      id={checkboxId}
                      type="checkbox"
                      checked={isChecked}
                      disabled={disabled}
                      onChange={() => onToggleDocument(doc.document_id)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-cedar-200 accent-terracotta-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
                    />
                    <span className="flex flex-col">
                      <span className="font-medium leading-snug">
                        {doc.document_title}
                      </span>
                      <span className="text-xs text-cedar-500">
                        {doc.page_count}{" "}
                        {doc.page_count === 1 ? "page" : "pages"} &bull;{" "}
                        {doc.passage_count}{" "}
                        {doc.passage_count === 1
                          ? "Policy Passage"
                          : "Policy Passages"}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
      )}
    </div>
  );
}
