export interface Citation {
  index: number;
  document_id: string;
  document_title: string;
  filename: string;
  section_heading: string;
  page_number: number;
  text: string;
  score: number;
}

export interface ChatMessagePayload {
  role: "user" | "assistant";
  content: string;
}

export interface ChatMetaPayload {
  query: string;
  citations: Citation[];
}

export type ChatErrorCode = "model_busy";

export interface ChatStreamCallbacks {
  onMeta: (meta: ChatMetaPayload) => void;
  onToken: (text: string) => void;
  onDone: () => void;
  onError: (message: string, code?: ChatErrorCode) => void;
}

export { getPolicyDocumentUrl } from "./policies";

function dispatchSseBlock(block: string, callbacks: ChatStreamCallbacks): void {
  const trimmed = block.trim();
  if (!trimmed) {
    return;
  }

  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of trimmed.split(/\r?\n/)) {
    if (line.startsWith("event:")) {
      eventName = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trim());
    }
  }

  if (dataLines.length === 0) {
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(dataLines.join("\n"));
  } catch {
    callbacks.onError("Received malformed stream data from the server.");
    return;
  }

  if (eventName === "meta" && isMetaPayload(parsed)) {
    callbacks.onMeta(parsed);
  } else if (eventName === "token" && isTokenPayload(parsed)) {
    callbacks.onToken(parsed.text);
  } else if (eventName === "done") {
    callbacks.onDone();
  } else if (eventName === "error" && isErrorPayload(parsed)) {
    callbacks.onError(
      parsed.message,
      parsed.code === "model_busy" ? "model_busy" : undefined,
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMetaPayload(value: unknown): value is ChatMetaPayload {
  return (
    isRecord(value) &&
    typeof value.query === "string" &&
    Array.isArray(value.citations)
  );
}

function isTokenPayload(value: unknown): value is { text: string } {
  return isRecord(value) && typeof value.text === "string";
}

function isErrorPayload(
  value: unknown,
): value is { message: string; code?: unknown } {
  return isRecord(value) && typeof value.message === "string";
}

export async function streamChatQuestion(
  messages: ChatMessagePayload[],
  callbacks: ChatStreamCallbacks,
  signal?: AbortSignal,
  documentIds?: string[],
): Promise<void> {
  const payload: {
    messages: ChatMessagePayload[];
    document_ids?: string[];
  } = { messages };
  if (documentIds && documentIds.length > 0) {
    payload.document_ids = documentIds;
  }

  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    let errorMessage = `Request failed with status ${response.status}.`;
    try {
      const errorBody: unknown = await response.json();
      if (isRecord(errorBody) && typeof errorBody.detail === "string") {
        errorMessage = errorBody.detail;
      }
    } catch {
      // Fall back to HTTP status error message when body is not JSON.
    }
    callbacks.onError(errorMessage);
    return;
  }

  if (!response.body) {
    callbacks.onError("The server returned an empty response stream.");
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex !== -1) {
      const block = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      dispatchSseBlock(block, callbacks);
      separatorIndex = buffer.indexOf("\n\n");
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    dispatchSseBlock(buffer, callbacks);
  }
}
