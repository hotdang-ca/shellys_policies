export interface PolicyDocumentSummary {
  document_id: string;
  document_title: string;
  filename: string;
  page_count: number;
  passage_count: number;
  ingested_at: string;
}

export interface PolicyCatalog {
  documents: PolicyDocumentSummary[];
  readOnlyMode: boolean;
}

export class PolicyApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PolicyApiError";
    this.status = status;
  }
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

function buildMutationHeaders(
  adminPasscode?: string | null,
): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (adminPasscode) {
    headers["X-Admin-Passcode"] = adminPasscode;
  }
  return headers;
}

export async function verifyAdminPasscode(passcode: string): Promise<void> {
  const response = await fetch("/api/admin/verify", {
    method: "POST",
    headers: buildMutationHeaders(passcode),
  });

  if (!response.ok) {
    throw new PolicyApiError(
      await readErrorDetail(response, "Unable to verify admin passcode"),
      response.status,
    );
  }
}

export async function uploadPolicyDocument(
  file: File,
  adminPasscode?: string | null,
): Promise<PolicyDocumentSummary> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/policies/upload", {
    method: "POST",
    body: formData,
    headers: buildMutationHeaders(adminPasscode),
  });

  if (!response.ok) {
    throw new PolicyApiError(
      await readErrorDetail(response, "Unable to upload Policy Document"),
      response.status,
    );
  }

  const payload: unknown = await response.json();
  if (!isPolicyDocumentSummary(payload)) {
    throw new Error("Unexpected upload response payload.");
  }

  return payload;
}

export async function deletePolicyDocument(
  documentId: string,
  adminPasscode?: string | null,
): Promise<void> {
  const response = await fetch(
    `/api/policies/${encodeURIComponent(documentId)}`,
    {
      method: "DELETE",
      headers: buildMutationHeaders(adminPasscode),
    },
  );

  if (!response.ok) {
    throw new PolicyApiError(
      await readErrorDetail(response, "Unable to delete Policy Document"),
      response.status,
    );
  }
}

export async function reindexPolicyDocument(
  documentId: string,
  adminPasscode?: string | null,
): Promise<PolicyDocumentSummary> {
  const response = await fetch(
    `/api/policies/${encodeURIComponent(documentId)}/reindex`,
    {
      method: "POST",
      headers: buildMutationHeaders(adminPasscode),
    },
  );

  if (!response.ok) {
    throw new PolicyApiError(
      await readErrorDetail(response, "Unable to re-index Policy Document"),
      response.status,
    );
  }

  const payload: unknown = await response.json();
  if (!isPolicyDocumentSummary(payload)) {
    throw new Error("Unexpected re-index response payload.");
  }

  return payload;
}

export async function reindexAllPolicyDocuments(
  adminPasscode?: string | null,
): Promise<PolicyDocumentSummary[]> {
  const response = await fetch("/api/policies/reindex", {
    method: "POST",
    headers: buildMutationHeaders(adminPasscode),
  });

  if (!response.ok) {
    throw new PolicyApiError(
      await readErrorDetail(response, "Unable to re-index Policy Documents"),
      response.status,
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
): Promise<PolicyCatalog> {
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

  const readOnlyMode =
    typeof payload.read_only_mode === "boolean"
      ? payload.read_only_mode
      : false;

  return {
    documents: payload.documents,
    readOnlyMode,
  };
}
