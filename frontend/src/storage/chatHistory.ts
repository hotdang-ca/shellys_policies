import type { ChatErrorCode, Citation } from "../api/chat";

export const CHAT_HISTORY_STORAGE_KEY = "shellys-policies:chat-history:v1";

export interface ChatTurn {
  id: string;
  question: string;
  answer: string;
  citations: Citation[];
  status: "retrieving" | "streaming" | "complete" | "error";
  errorMessage: string | null;
  errorCode?: ChatErrorCode | null;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const storage = window.localStorage;
    if (
      storage &&
      typeof storage.getItem === "function" &&
      typeof storage.setItem === "function" &&
      typeof storage.removeItem === "function"
    ) {
      return storage;
    }
  } catch {
    return null;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCitation(value: unknown): value is Citation {
  return (
    isRecord(value) &&
    typeof value.index === "number" &&
    typeof value.document_id === "string" &&
    typeof value.document_title === "string" &&
    typeof value.filename === "string" &&
    typeof value.section_heading === "string" &&
    typeof value.page_number === "number" &&
    typeof value.text === "string" &&
    typeof value.score === "number"
  );
}

function parsePersistedTurn(value: unknown): ChatTurn | null {
  if (!isRecord(value)) {
    return null;
  }
  if (
    typeof value.id !== "string" ||
    typeof value.question !== "string" ||
    typeof value.answer !== "string" ||
    !Array.isArray(value.citations)
  ) {
    return null;
  }

  const citations = value.citations.filter(isCitation);
  const errorMessage =
    typeof value.errorMessage === "string" ? value.errorMessage : null;
  const errorCode: ChatErrorCode | null =
    value.errorCode === "model_busy" ? "model_busy" : null;
  const rawStatus = value.status;

  if (rawStatus === "error") {
    return {
      id: value.id,
      question: value.question,
      answer: value.answer,
      citations,
      status: "error",
      errorMessage,
      errorCode,
    };
  }

  if (!value.answer.trim()) {
    return null;
  }

  return {
    id: value.id,
    question: value.question,
    answer: value.answer,
    citations,
    status: "complete",
    errorMessage: null,
  };
}

export function loadChatHistory(): ChatTurn[] {
  const storage = getStorage();
  if (!storage) {
    return [];
  }
  try {
    const raw = storage.getItem(CHAT_HISTORY_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .map(parsePersistedTurn)
      .filter((turn): turn is ChatTurn => turn !== null);
  } catch {
    return [];
  }
}

export function saveChatHistory(turns: ChatTurn[]): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    if (turns.length === 0) {
      storage.removeItem(CHAT_HISTORY_STORAGE_KEY);
      return;
    }
    storage.setItem(CHAT_HISTORY_STORAGE_KEY, JSON.stringify(turns));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function clearChatHistory(): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(CHAT_HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully.
  }
}
