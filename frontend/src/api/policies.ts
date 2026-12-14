export interface PolicyDocumentSummary {
  document_id: string;
  document_title: string;
  filename: string;
  page_count: number;
  passage_count: number;
  ingested_at: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPolicyDocumentSummary(
  value: unknown,
): value is PolicyDocumentSummary {
  return (
    isRecord(value) &&
    typeof value.document_id === "string" &&
    typeof value.document_title === "string" &&
    typeof value.filename === "string" &&
    typeof value.page_count === "number" &&
    typeof value.passage_count === "number" &&
    typeof value.ingested_at === "string"
  );
}

export async function fetchPolicyDocuments(
  signal?: AbortSignal,
): Promise<PolicyDocumentSummary[]> {
  const response = await fetch("/api/policies", {
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Unable to load Policy Documents (${response.status}).`);
  }

  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.documents) ||
    !payload.documents.every(isPolicyDocumentSummary)
  ) {
    throw new Error("Unexpected Policy Documents response payload.");
  }

  return payload.documents;
}
