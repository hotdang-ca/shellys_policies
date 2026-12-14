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

export const MAX_POLICY_UPLOAD_BYTES = 20 * 1024 * 1024;

export function getPolicyDocumentUrl(filename: string): string {
  return `/api/policies/documents/${encodeURIComponent(filename)}`;
}

async function readErrorDetail(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const payload: unknown = await response.json();
    if (isRecord(payload) && typeof payload.detail === "string") {
      return payload.detail;
    }
  } catch {
    // Non-JSON error body; fall back to status message.
  }
  return `${fallback} (${response.status}).`;
}

export async function uploadPolicyDocument(
  file: File,
): Promise<PolicyDocumentSummary> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/policies/upload", {
    method: "POST",
    body: formData,
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(
      await readErrorDetail(response, "Unable to upload Policy Document"),
    );
  }

  const payload: unknown = await response.json();
  if (!isPolicyDocumentSummary(payload)) {
    throw new Error("Unexpected upload response payload.");
  }

  return payload;
}

export async function deletePolicyDocument(documentId: string): Promise<void> {
  const response = await fetch(
    `/api/policies/${encodeURIComponent(documentId)}`,
    {
      method: "DELETE",
      headers: { Accept: "application/json" },
    },
  );

  if (!response.ok) {
    throw new Error(
      await readErrorDetail(response, "Unable to delete Policy Document"),
    );
  }
}

export async function reindexPolicyDocument(
  documentId: string,
): Promise<PolicyDocumentSummary> {
  const response = await fetch(
    `/api/policies/${encodeURIComponent(documentId)}/reindex`,
    {
      method: "POST",
      headers: { Accept: "application/json" },
    },
  );

  if (!response.ok) {
    throw new Error(
      await readErrorDetail(response, "Unable to re-index Policy Document"),
    );
  }

  const payload: unknown = await response.json();
  if (!isPolicyDocumentSummary(payload)) {
    throw new Error("Unexpected re-index response payload.");
  }

  return payload;
}

export async function reindexAllPolicyDocuments(): Promise<
  PolicyDocumentSummary[]
> {
  const response = await fetch("/api/policies/reindex", {
    method: "POST",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(
      await readErrorDetail(response, "Unable to re-index Policy Documents"),
    );
  }

  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.documents) ||
    !payload.documents.every(isPolicyDocumentSummary)
  ) {
    throw new Error("Unexpected re-index all response payload.");
  }

  return payload.documents;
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
