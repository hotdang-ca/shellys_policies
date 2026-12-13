export interface QdrantHealth {
  status: "connected" | "unreachable";
  collections_count?: number;
  error?: string;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  api: "ok";
  qdrant: QdrantHealth;
}

export type SystemHealthState =
  | { kind: "loading" }
  | { kind: "ok"; data: HealthResponse }
  | { kind: "degraded"; data: HealthResponse }
  | { kind: "offline"; error: string };

export async function fetchSystemHealth(
  signal?: AbortSignal,
): Promise<SystemHealthState> {
  try {
    const response = await fetch("/api/health", { signal });
    const data = (await response.json()) as Partial<HealthResponse>;

    if (
      response.ok &&
      data.status === "ok" &&
      data.api === "ok" &&
      data.qdrant?.status === "connected"
    ) {
      return { kind: "ok", data: data as HealthResponse };
    }

    if (data.api === "ok" && data.qdrant?.status === "unreachable") {
      return { kind: "degraded", data: data as HealthResponse };
    }

    return {
      kind: "offline",
      error: `Unexpected health response (HTTP ${response.status}).`,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    const message =
      err instanceof Error ? err.message : "Unable to reach the backend API.";
    return { kind: "offline", error: message };
  }
}
