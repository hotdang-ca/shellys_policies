import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "./App";

describe("App walking skeleton", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the Shelly's Indigenous Bistro editorial shell and confirms live backend and Qdrant connectivity", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "ok",
            api: "ok",
            qdrant: { status: "connected", collections_count: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ documents: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    render(<App />);

    const header = screen.getByRole("banner");
    expect(
      within(header).getByRole("heading", { name: /shelly's policies/i }),
    ).toBeInTheDocument();
    expect(
      within(header).getByText(/shelly's indigenous bistro/i),
    ).toBeInTheDocument();

    expect(await screen.findByText(/api connected/i)).toBeInTheDocument();
    expect(await screen.findByText(/qdrant connected/i)).toBeInTheDocument();
  });

  it("shows degraded status when the API is reachable but Qdrant is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "degraded",
          api: "ok",
          qdrant: { status: "unreachable", error: "Connection refused" },
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<App />);

    expect(await screen.findByText(/api connected/i)).toBeInTheDocument();
    expect(await screen.findByText(/qdrant unreachable/i)).toBeInTheDocument();
  });

  it("shows offline status when the backend cannot be reached", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new TypeError("Failed to fetch"),
    );

    render(<App />);

    expect(await screen.findByText(/api unreachable/i)).toBeInTheDocument();
  });

  it("shows offline status when the backend returns an unexpected 500 JSON error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Internal server error" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<App />);

    expect(await screen.findByText(/api unreachable/i)).toBeInTheDocument();
  });
});
