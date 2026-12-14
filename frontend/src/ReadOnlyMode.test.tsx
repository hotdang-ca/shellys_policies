import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import type { PolicyDocumentSummary } from "./api/policies";
import { ADMIN_PASSCODE_STORAGE_KEY } from "./storage/adminSession";

const HANDBOOK_DOC: PolicyDocumentSummary = {
  document_id: "01_employee_handbook",
  document_title: "Employee Handbook",
  filename: "01_employee_handbook.pdf",
  page_count: 6,
  passage_count: 14,
  ingested_at: "2026-12-13T18:30:00+00:00",
};

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockHealthyStatusResponse(): Response {
  return mockJsonResponse({
    status: "ok",
    api: "ok",
    qdrant: { status: "connected", collections_count: 1 },
  });
}

describe("Read-Only Demo Mode & Admin Unlock", () => {
  afterEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("shows a read-only indicator and hides mutation controls until unlocked when read_only_mode is true", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({
          documents: [HANDBOOK_DOC],
          read_only_mode: true,
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Policy Manager/i }),
    );

    expect(await screen.findByText("Employee Handbook")).toBeInTheDocument();
    expect(screen.getByText(/Read-Only Mode/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Unlock Admin/i }),
    ).toBeInTheDocument();

    // Reading/opening Policy Documents remains available
    expect(
      screen.getByRole("link", { name: /Open Policy Document/i }),
    ).toBeInTheDocument();

    // Mutation controls are hidden while locked
    expect(
      screen.queryByRole("region", {
        name: /Policy Document upload dropzone/i,
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Re-index All/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Re-index$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Delete$/i }),
    ).not.toBeInTheDocument();
  });

  it("shows no read-only controls and allows mutations directly when read_only_mode is false", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({
          documents: [HANDBOOK_DOC],
          read_only_mode: false,
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Policy Manager/i }),
    );
    expect(await screen.findByText("Employee Handbook")).toBeInTheDocument();

    expect(screen.queryByText(/Read-Only Mode/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Unlock Admin/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Lock$/i }),
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole("region", { name: /Policy Document upload dropzone/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Re-index All/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Delete$/i }),
    ).toBeInTheDocument();
  });

  it("shows an error on invalid passcode, unlocks on valid passcode, sends X-Admin-Passcode on mutations, and re-locks cleanly", async () => {
    const validPasscode = "cedar-secret-42";
    let receivedReindexHeader: string | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = new Headers(init?.headers);
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({
          documents: [HANDBOOK_DOC],
          read_only_mode: true,
        });
      }
      if (url === "/api/admin/verify" && init?.method === "POST") {
        if (headers.get("X-Admin-Passcode") === validPasscode) {
          return mockJsonResponse({ authorized: true, read_only_mode: true });
        }
        return mockJsonResponse(
          { detail: "Invalid or missing admin passcode." },
          403,
        );
      }
      if (url === "/api/policies/reindex" && init?.method === "POST") {
        receivedReindexHeader = headers.get("X-Admin-Passcode");
        return mockJsonResponse({
          documents: [{ ...HANDBOOK_DOC, content_hash: "h1" }],
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Policy Manager/i }),
    );
    await screen.findByText("Employee Handbook");

    // Open Unlock Admin modal
    fireEvent.click(screen.getByRole("button", { name: /Unlock Admin/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("open");

    const passcodeInput = within(dialog).getByLabelText(/Admin Passcode/i);
    const submitButton = within(dialog).getByRole("button", {
      name: /^Unlock$/i,
    });

    // Submit an invalid passcode -> shows error, remains locked, nothing saved
    fireEvent.change(passcodeInput, { target: { value: "wrong-pass" } });
    fireEvent.click(submitButton);

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /Invalid or missing admin passcode/i,
    );
    expect(dialog).toHaveAttribute("open");
    expect(
      window.sessionStorage.getItem(ADMIN_PASSCODE_STORAGE_KEY),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Re-index All/i }),
    ).not.toBeInTheDocument();

    // Submit the valid passcode -> unlocks, persists to sessionStorage, closes modal
    fireEvent.change(passcodeInput, { target: { value: validPasscode } });
    fireEvent.click(submitButton);

    expect(await screen.findByText(/Admin Unlocked/i)).toBeInTheDocument();
    expect(dialog).not.toHaveAttribute("open");
    expect(window.sessionStorage.getItem(ADMIN_PASSCODE_STORAGE_KEY)).toBe(
      validPasscode,
    );

    // Mutation controls are revealed and send X-Admin-Passcode
    expect(
      screen.getByRole("region", { name: /Policy Document upload dropzone/i }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Re-index All/i }));

    await screen.findByText(/Re-indexed 1 Policy Document/i);
    expect(receivedReindexHeader).toBe(validPasscode);

    // Clicking Lock clears sessionStorage and hides mutation controls again
    fireEvent.click(screen.getByRole("button", { name: /^Lock$/i }));
    expect(
      window.sessionStorage.getItem(ADMIN_PASSCODE_STORAGE_KEY),
    ).toBeNull();
    expect(screen.getByText("Read-Only Mode")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Unlock Admin/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Re-index All/i }),
    ).not.toBeInTheDocument();
  });

  it("restores unlocked state from sessionStorage and re-locks automatically if a mutation returns 403", async () => {
    window.sessionStorage.setItem(ADMIN_PASSCODE_STORAGE_KEY, "stale-passcode");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({
          documents: [HANDBOOK_DOC],
          read_only_mode: true,
        });
      }
      if (url === "/api/policies/reindex" && init?.method === "POST") {
        return mockJsonResponse(
          { detail: "Invalid or missing admin passcode." },
          403,
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Policy Manager/i }),
    );
    expect(await screen.findByText(/Admin Unlocked/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Re-index All/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Invalid or missing admin passcode/i,
    );
    expect(
      window.sessionStorage.getItem(ADMIN_PASSCODE_STORAGE_KEY),
    ).toBeNull();
    expect(screen.getByText(/Read-Only Mode/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Re-index All/i }),
    ).not.toBeInTheDocument();
  });
});
