import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { type ChatMessagePayload, streamChatQuestion } from "./api/chat";
import { fetchSystemHealth, type SystemHealthState } from "./api/health";
import {
  fetchPolicyDocuments,
  type PolicyDocumentSummary,
} from "./api/policies";
import { CitationCard, getCitationCardId } from "./components/CitationCard";
import { CitationText } from "./components/CitationText";
import { PolicyFilterBar } from "./components/PolicyFilterBar";
import { PolicyManager } from "./components/PolicyManager";
import {
  type ChatTurn,
  clearChatHistory,
  loadChatHistory,
  saveChatHistory,
} from "./storage/chatHistory";
import { projectCitedPassages } from "./utils/citations";

function createTurnId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `turn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function citationKey(turnId: string, index: number): string {
  return `${turnId}:${index}`;
}

type ActiveTurnPhase = "retrieving" | "drafting" | "streaming";

function getActiveTurnPhase(turn: ChatTurn): ActiveTurnPhase | null {
  if (turn.errorMessage) {
    return null;
  }
  if (turn.status === "retrieving") {
    return "retrieving";
  }
  if (turn.status === "streaming") {
    return turn.answer ? "streaming" : "drafting";
  }
  return null;
}

const TURN_PHASE_UI: Record<
  ActiveTurnPhase,
  {
    badgeLabel: string;
    buttonLabel: string;
    badgeClassName: string;
    dotClassName: string;
  }
> = {
  retrieving: {
    badgeLabel: "Searching Policy Passages...",
    buttonLabel: "Searching...",
    badgeClassName:
      "border-terracotta-200 bg-terracotta-50 text-terracotta-700",
    dotClassName: "bg-terracotta-600",
  },
  drafting: {
    badgeLabel: "Drafting grounded answer...",
    buttonLabel: "Drafting...",
    badgeClassName: "border-sage-200 bg-sage-50 text-sage-800",
    dotClassName: "bg-sage-700",
  },
  streaming: {
    badgeLabel: "Streaming grounded answer...",
    buttonLabel: "Answering...",
    badgeClassName: "border-sage-200 bg-sage-50 text-sage-800",
    dotClassName: "bg-sage-700",
  },
};

const STARTER_QUESTIONS: readonly string[] = [
  "How many days notice is required for planned vacation?",
  "What are the benefits for full-time staff?",
  "What is the dress code for kitchen and front-of-house staff?",
  "When do staff qualify for a complimentary shift meal?",
];

function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: "healthy" | "warning" | "error" | "neutral";
}) {
  const styles: Record<typeof tone, string> = {
    healthy: "bg-sage-50 text-sage-800 border-sage-200",
    warning: "bg-terracotta-50 text-terracotta-700 border-terracotta-200",
    error: "bg-terracotta-50 text-terracotta-700 border-terracotta-200",
    neutral: "bg-parchment text-cedar-700 border-linen",
  };

  const dotStyles: Record<typeof tone, string> = {
    healthy: "bg-sage-700",
    warning: "bg-terracotta-600",
    error: "bg-terracotta-700",
    neutral: "bg-cedar-500 animate-pulse",
  };

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium tracking-wide ${styles[tone]}`}
    >
      <span
        className={`h-2 w-2 rounded-full ${dotStyles[tone]}`}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

export default function App() {
  const [activeView, setActiveView] = useState<"chat" | "manager">("chat");
  const [health, setHealth] = useState<SystemHealthState>({ kind: "loading" });
  const [policyDocuments, setPolicyDocuments] = useState<
    PolicyDocumentSummary[]
  >([]);
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [policyDocumentsError, setPolicyDocumentsError] = useState<
    string | null
  >(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [questionInput, setQuestionInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>(() => loadChatHistory());
  const [expandedCitations, setExpandedCitations] = useState<Set<string>>(
    () => new Set(),
  );
  const [highlightedCitation, setHighlightedCitation] = useState<{
    turnId: string;
    index: number;
  } | null>(null);
  const [scrollTargetTurnId, setScrollTargetTurnId] = useState<string | null>(
    null,
  );
  const chatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    saveChatHistory(turns);
  }, [turns]);

  useEffect(() => {
    if (!scrollTargetTurnId) {
      return;
    }
    const turnElement = document.getElementById(`turn-${scrollTargetTurnId}`);
    if (turnElement && typeof turnElement.scrollIntoView === "function") {
      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      turnElement.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "start",
      });
    }
    setScrollTargetTurnId(null);
  }, [scrollTargetTurnId]);

  const loadPolicyDocuments = useCallback(async (signal?: AbortSignal) => {
    setPolicyDocumentsError(null);
    try {
      const catalog = await fetchPolicyDocuments(signal);
      setPolicyDocuments(catalog.documents);
      setReadOnlyMode(catalog.readOnlyMode);
      setSelectedDocumentIds((prev) => {
        const validIds = new Set(
          catalog.documents.map((doc) => doc.document_id),
        );
        const filtered = prev.filter((id) => validIds.has(id));
        return filtered.length === prev.length ? prev : filtered;
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setPolicyDocuments([]);
      setPolicyDocumentsError("Unable to load Policy Documents for filtering.");
    }
  }, []);

  const checkHealth = useCallback(
    async (signal?: AbortSignal) => {
      setHealth({ kind: "loading" });
      try {
        const nextState = await fetchSystemHealth(signal);
        setHealth(nextState);
        if (nextState.kind === "ok") {
          void loadPolicyDocuments(signal);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setHealth({
          kind: "offline",
          error: "Unable to reach the backend API.",
        });
      }
    },
    [loadPolicyDocuments],
  );

  useEffect(() => {
    const controller = new AbortController();
    void checkHealth(controller.signal);
    return () => {
      controller.abort();
      chatAbortRef.current?.abort();
    };
  }, [checkHealth]);

  const handleToggleDocumentFilter = useCallback((documentId: string) => {
    setSelectedDocumentIds((prev) =>
      prev.includes(documentId)
        ? prev.filter((id) => id !== documentId)
        : [...prev, documentId],
    );
  }, []);

  const handleClearDocumentFilters = useCallback(() => {
    setSelectedDocumentIds([]);
  }, []);

  const handleSelectCitation = useCallback((turnId: string, index: number) => {
    const key = citationKey(turnId, index);
    setExpandedCitations((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setHighlightedCitation({ turnId, index });
    const card = document.getElementById(getCitationCardId(index, turnId));
    if (card && typeof card.scrollIntoView === "function") {
      card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, []);

  const handleToggleCitation = useCallback(
    (turnId: string, index: number, nextOpen: boolean) => {
      const key = citationKey(turnId, index);
      setExpandedCitations((prev) => {
        const next = new Set(prev);
        if (nextOpen) {
          next.add(key);
        } else {
          next.delete(key);
        }
        return next;
      });
    },
    [],
  );

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed) {
      return;
    }

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    const priorMessages: ChatMessagePayload[] = turns.flatMap((priorTurn) => {
      if (priorTurn.status !== "complete" || !priorTurn.answer.trim()) {
        return [];
      }
      return [
        { role: "user" as const, content: priorTurn.question },
        { role: "assistant" as const, content: priorTurn.answer },
      ];
    });
    const requestMessages: ChatMessagePayload[] = [
      ...priorMessages,
      { role: "user", content: trimmed },
    ];

    const turnId = createTurnId();
    const updateCurrentTurn = (updater: (turn: ChatTurn) => ChatTurn) => {
      setTurns((prev) =>
        prev.map((item) => (item.id === turnId ? updater(item) : item)),
      );
    };

    setTurns((prev) => [
      ...prev,
      {
        id: turnId,
        question: trimmed,
        answer: "",
        citations: [],
        status: "retrieving",
        errorMessage: null,
        errorCode: null,
      },
    ]);
    setScrollTargetTurnId(turnId);
    setQuestionInput("");

    try {
      await streamChatQuestion(
        requestMessages,
        {
          onMeta: (meta) => {
            updateCurrentTurn((current) => ({
              ...current,
              citations: meta.citations,
              status: "streaming",
            }));
          },
          onToken: (text) => {
            updateCurrentTurn((current) => ({
              ...current,
              answer: current.answer + text,
              status: "streaming",
            }));
          },
          onDone: () => {
            updateCurrentTurn((current) =>
              current.status !== "error"
                ? { ...current, status: "complete" }
                : current,
            );
          },
          onError: (message, code) => {
            updateCurrentTurn((current) => ({
              ...current,
              status: "error",
              errorMessage: message,
              errorCode: code ?? null,
            }));
          },
        },
        controller.signal,
        selectedDocumentIds,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      updateCurrentTurn((current) => ({
        ...current,
        status: "error",
        errorMessage:
          "Unable to reach the policy assistant. Please check that the backend is running and try again.",
      }));
    }
  };

  const handleNewChat = useCallback(() => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setTurns([]);
    setExpandedCitations(new Set());
    setHighlightedCitation(null);
    setQuestionInput("");
    clearChatHistory();
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitQuestion(questionInput);
  };

  const activeTurnPhase =
    turns
      .map(getActiveTurnPhase)
      .find((phase): phase is ActiveTurnPhase => phase !== null) ?? null;
  const isBusy = activeTurnPhase !== null;
  const submitButtonLabel = activeTurnPhase
    ? TURN_PHASE_UI[activeTurnPhase].buttonLabel
    : "Ask";

  return (
    <div className="min-h-screen bg-cream text-cedar-950 flex flex-col">
      <header className="border-b border-linen bg-parchment/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-terracotta-700">
              Shelly&apos;s Indigenous Bistro
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-cedar-950 sm:text-3xl">
              Shelly&apos;s Policies
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <nav
              aria-label="Workspace views"
              className="inline-flex rounded-full border border-cedar-200 bg-cream p-1"
            >
              <button
                type="button"
                aria-pressed={activeView === "chat"}
                onClick={() => setActiveView("chat")}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 ${
                  activeView === "chat"
                    ? "bg-terracotta-600 text-cream"
                    : "text-cedar-700 hover:text-cedar-950"
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                aria-pressed={activeView === "manager"}
                onClick={() => setActiveView("manager")}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 ${
                  activeView === "manager"
                    ? "bg-terracotta-600 text-cream"
                    : "text-cedar-700 hover:text-cedar-950"
                }`}
              >
                Policy Manager
                {policyDocuments.length > 0
                  ? ` (${policyDocuments.length})`
                  : ""}
              </button>
            </nav>

            <output
              aria-live="polite"
              className="flex flex-wrap items-center gap-2"
            >
              {health.kind === "loading" && (
                <StatusBadge label="Checking services..." tone="neutral" />
              )}
              {health.kind === "ok" && (
                <>
                  <StatusBadge label="API Connected" tone="healthy" />
                  <StatusBadge label="Qdrant Connected" tone="healthy" />
                </>
              )}
              {health.kind === "degraded" && (
                <>
                  <StatusBadge label="API Connected" tone="healthy" />
                  <StatusBadge label="Qdrant Unreachable" tone="warning" />
                </>
              )}
              {health.kind === "offline" && (
                <StatusBadge label="API Unreachable" tone="error" />
              )}
              <button
                type="button"
                onClick={() => void checkHealth()}
                className="rounded-full border border-cedar-200 bg-cream px-3 py-1 text-xs font-medium text-cedar-700 transition hover:border-cedar-500 hover:text-cedar-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
              >
                Recheck
              </button>
            </output>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-8">
        {health.kind === "degraded" && (
          <section
            aria-label="Service diagnostics"
            className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-5 py-4 text-sm text-terracotta-700"
          >
            <strong className="font-semibold">
              Qdrant is currently unreachable.
            </strong>{" "}
            Start Qdrant with{" "}
            <code className="font-mono">docker compose up -d</code> and click
            Recheck.
          </section>
        )}

        {health.kind === "offline" && (
          <section
            aria-label="Service diagnostics"
            className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-5 py-4 text-sm text-terracotta-700"
          >
            <strong className="font-semibold">Backend API is offline.</strong>{" "}
            Start the FastAPI service on port 8000 and click Recheck.
          </section>
        )}

        {activeView === "manager" ? (
          <PolicyManager
            documents={policyDocuments}
            readOnlyMode={readOnlyMode}
            errorMessage={policyDocumentsError}
            onDocumentsChanged={() => loadPolicyDocuments()}
          />
        ) : (
          <>
            {turns.length === 0 && (
              <div className="flex flex-col gap-5">
                <section className="rounded-2xl border border-linen bg-parchment/60 p-7 shadow-xs">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sage-700">
                    Workplace Policy Assistant
                  </p>
                  <h2 className="mt-2 text-2xl font-medium text-cedar-900 sm:text-3xl">
                    Grounded answers from our Policy Documents, cited to the
                    page.
                  </h2>
                  <p className="mt-3 max-w-2xl text-base leading-relaxed text-cedar-700">
                    Ask plain-language questions about scheduling, time-off
                    notice, kitchen food safety, or opening and closing
                    procedures. Every answer cites the exact Policy Passages
                    supporting it and flags conflicting rules for management
                    confirmation.
                  </p>
                </section>

                <section
                  aria-label="Starter policy questions"
                  className="rounded-2xl border border-linen bg-parchment/40 p-6 shadow-xs"
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-cedar-700">
                    Try a starter question
                  </p>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    {STARTER_QUESTIONS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void submitQuestion(prompt)}
                        className="rounded-xl border border-cedar-200 bg-cream px-4 py-3 text-left text-sm font-medium text-cedar-900 transition hover:border-terracotta-600 hover:bg-terracotta-50/50 hover:text-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {turns.length > 0 && (
              <section
                aria-label="Policy conversation"
                className="flex flex-col gap-6"
              >
                <div className="flex items-center justify-between gap-3 border-b border-linen pb-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-cedar-500">
                    Active Conversation ({turns.length}{" "}
                    {turns.length === 1 ? "turn" : "turns"})
                  </p>
                  <button
                    type="button"
                    onClick={handleNewChat}
                    className="rounded-full border border-cedar-200 bg-cream px-3.5 py-1.5 text-xs font-semibold text-cedar-700 transition hover:border-terracotta-600 hover:bg-terracotta-50 hover:text-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
                  >
                    New Chat
                  </button>
                </div>

                {turns.map((currentTurn) => {
                  const projected = projectCitedPassages(
                    currentTurn.answer,
                    currentTurn.citations,
                  );
                  const trayConfig =
                    currentTurn.status === "error" &&
                    currentTurn.errorCode === "model_busy" &&
                    currentTurn.citations.length > 0
                      ? {
                          passages: currentTurn.citations,
                          heading: `Relevant Policy Passages (${currentTurn.citations.length})`,
                          subtitle:
                            "While the model service is busy, expand any card below or open the Policy Document directly to review.",
                        }
                      : currentTurn.status === "complete" &&
                          projected.citations.length > 0
                        ? {
                            passages: projected.citations,
                            heading: `Grounded Citations (${projected.citations.length})`,
                            subtitle:
                              "Select an inline Citation or expand a card to inspect the exact Policy Passage.",
                          }
                        : null;
                  const highlightedIndexForTurn =
                    highlightedCitation?.turnId === currentTurn.id
                      ? highlightedCitation.index
                      : null;
                  const citationsHeadingId = `${currentTurn.id}-citations-heading`;

                  const phase = getActiveTurnPhase(currentTurn);
                  const phaseUi = phase ? TURN_PHASE_UI[phase] : null;
                  const isAwaitingFirstToken =
                    phase === "retrieving" || phase === "drafting";
                  const isStreamingTokens = phase === "streaming";

                  return (
                    <div
                      key={currentTurn.id}
                      id={`turn-${currentTurn.id}`}
                      className="flex flex-col gap-4"
                    >
                      <div className="self-end rounded-2xl border border-terracotta-200 bg-terracotta-50/70 px-5 py-3.5 text-base text-cedar-950 shadow-xs sm:max-w-2xl">
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-terracotta-700">
                          Your Question
                        </p>
                        <p className="mt-1">{currentTurn.question}</p>
                      </div>

                      <article
                        aria-live="polite"
                        aria-busy={phase !== null}
                        className="rounded-2xl border border-cedar-200 border-l-4 border-l-sage-700 bg-white/90 p-6 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage-700">
                            Policy Assistant
                          </p>
                          {phaseUi && (
                            <span
                              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${phaseUi.badgeClassName}`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full motion-safe:animate-pulse ${phaseUi.dotClassName}`}
                                aria-hidden="true"
                              />
                              {phaseUi.badgeLabel}
                            </span>
                          )}
                        </div>

                        {currentTurn.errorMessage && (
                          <div
                            role="alert"
                            className="mt-4 rounded-xl border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-sm text-terracotta-700"
                          >
                            {currentTurn.errorMessage}
                          </div>
                        )}

                        {isAwaitingFirstToken && (
                          <output
                            aria-label="Waiting for policy answer"
                            className="mt-4 block space-y-2.5"
                          >
                            <div className="h-3.5 w-11/12 rounded-full bg-linen/90 motion-safe:animate-pulse" />
                            <div className="h-3.5 w-4/5 rounded-full bg-linen/80 motion-safe:animate-pulse" />
                            <div className="h-3.5 w-2/3 rounded-full bg-linen/70 motion-safe:animate-pulse" />
                          </output>
                        )}

                        {currentTurn.answer && (
                          <div className="mt-3">
                            <CitationText
                              text={projected.answer}
                              citations={projected.citations}
                              highlightedCitationIndex={highlightedIndexForTurn}
                              onSelectCitation={(index) =>
                                handleSelectCitation(currentTurn.id, index)
                              }
                            />
                            {isStreamingTokens && (
                              <span
                                aria-hidden="true"
                                className="mt-2 inline-block h-4 w-2 rounded-xs bg-sage-700/70 align-middle motion-safe:animate-pulse"
                              />
                            )}
                          </div>
                        )}
                      </article>

                      {trayConfig && (
                        <section
                          aria-labelledby={citationsHeadingId}
                          className="rounded-2xl border border-cedar-200 bg-parchment/85 p-5 shadow-xs sm:ml-4"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2
                              id={citationsHeadingId}
                              className="text-sm font-semibold text-cedar-900"
                            >
                              {trayConfig.heading}
                            </h2>
                            <p className="text-xs text-cedar-500">
                              {trayConfig.subtitle}
                            </p>
                          </div>
                          <div className="mt-3 flex flex-col gap-2.5">
                            {trayConfig.passages.map((citation) => (
                              <CitationCard
                                key={citation.index}
                                idPrefix={currentTurn.id}
                                citation={citation}
                                isExpanded={expandedCitations.has(
                                  citationKey(currentTurn.id, citation.index),
                                )}
                                isHighlighted={
                                  highlightedIndexForTurn === citation.index
                                }
                                onToggle={(index, nextOpen) =>
                                  handleToggleCitation(
                                    currentTurn.id,
                                    index,
                                    nextOpen,
                                  )
                                }
                              />
                            ))}
                          </div>
                        </section>
                      )}
                    </div>
                  );
                })}
              </section>
            )}

            <form
              onSubmit={(event) => void handleSubmit(event)}
              className="mt-auto rounded-2xl border border-linen bg-parchment/70 p-4 shadow-xs"
            >
              <PolicyFilterBar
                documents={policyDocuments}
                selectedDocumentIds={selectedDocumentIds}
                errorMessage={policyDocumentsError}
                disabled={isBusy}
                onToggleDocument={handleToggleDocumentFilter}
                onClearFilters={handleClearDocumentFilters}
              />
              <label
                htmlFor="policy-question-input"
                className="block text-xs font-semibold uppercase tracking-[0.14em] text-cedar-700"
              >
                Ask a workplace policy question
              </label>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                <input
                  id="policy-question-input"
                  type="text"
                  value={questionInput}
                  onChange={(event) => setQuestionInput(event.target.value)}
                  placeholder="e.g. How many days notice is required for planned vacation?"
                  disabled={isBusy}
                  className="flex-1 rounded-xl border border-cedar-200 bg-cream px-4 py-3 text-base text-cedar-950 placeholder:text-cedar-500 focus:border-terracotta-600 focus:outline-none focus:ring-2 focus:ring-terracotta-200 disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={isBusy || !questionInput.trim()}
                  className="rounded-xl bg-terracotta-600 px-6 py-3 text-sm font-semibold text-cream transition hover:bg-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitButtonLabel}
                </button>
              </div>
            </form>
          </>
        )}
      </main>

      <footer className="border-t border-linen bg-parchment/50">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 text-xs text-cedar-500">
          <span>
            Shelly&apos;s Indigenous Bistro &bull; Internal Policy Reference
          </span>
          <span>Grounded Policy Q&amp;A with Citations</span>
        </div>
      </footer>
    </div>
  );
}
