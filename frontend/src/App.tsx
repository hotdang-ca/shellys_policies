import { useCallback, useEffect, useState } from "react";

import { type SystemHealthState, fetchSystemHealth } from "./api/health";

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
  const [health, setHealth] = useState<SystemHealthState>({ kind: "loading" });

  const checkHealth = useCallback(async (signal?: AbortSignal) => {
    setHealth({ kind: "loading" });
    try {
      const nextState = await fetchSystemHealth(signal);
      setHealth(nextState);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setHealth({ kind: "offline", error: "Unable to reach the backend API." });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void checkHealth(controller.signal);
    return () => controller.abort();
  }, [checkHealth]);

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
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-6 py-10">
        <section className="rounded-2xl border border-linen bg-parchment/60 p-8 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sage-700">
            Workplace Policy Assistant
          </p>
          <h2 className="mt-2 text-2xl font-medium text-cedar-900 sm:text-3xl">
            Grounded answers from our Policy Documents, cited to the page.
          </h2>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-cedar-700">
            Ask plain-language questions about scheduling, time-off notice,
            kitchen food safety, or opening and closing procedures. Every answer
            cites the exact Policy Passages supporting it and flags conflicting
            rules for management confirmation.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-linen bg-cream p-4">
              <h3 className="text-sm font-semibold text-cedar-900">
                Policy Documents
              </h3>
              <p className="mt-1 text-sm text-cedar-700">
                Indexed into Qdrant with hybrid dense and keyword retrieval.
              </p>
            </div>
            <div className="rounded-xl border border-linen bg-cream p-4">
              <h3 className="text-sm font-semibold text-cedar-900">
                Policy Passages
              </h3>
              <p className="mt-1 text-sm text-cedar-700">
                Section-aware excerpts preserving headings and page numbers.
              </p>
            </div>
            <div className="rounded-xl border border-linen bg-cream p-4">
              <h3 className="text-sm font-semibold text-cedar-900">
                Verifiable Citations
              </h3>
              <p className="mt-1 text-sm text-cedar-700">
                Inline numbered Citations tied directly to the underlying Policy
                Document.
              </p>
            </div>
          </div>
        </section>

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
      </main>

      <footer className="border-t border-linen bg-parchment/50">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 text-xs text-cedar-500">
          <span>
            Shelly&apos;s Indigenous Bistro &bull; Internal Policy Reference
          </span>
          <span>Walking Skeleton &bull; Ready for RAG Chat</span>
        </div>
      </footer>
    </div>
  );
}
