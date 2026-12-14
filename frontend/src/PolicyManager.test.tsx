import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "./App";
import type { PolicyDocumentSummary } from "./api/policies";

const HANDBOOK_DOC: PolicyDocumentSummary = {
  document_id: "01_employee_handbook",
  document_title: "Employee Handbook",
  filename: "01_employee_handbook.pdf",
  page_count: 6,
  passage_count: 14,
  ingested_at: "2026-12-13T18:30:00+00:00",
};

const KITCHEN_DOC: PolicyDocumentSummary = {
  document_id: "02_kitchen_food_safety",
  document_title: "Kitchen & Food Safety",
  filename: "02_kitchen_food_safety.pdf",
  page_count: 4,
  passage_count: 9,
  ingested_at: "2026-12-13T19:15:00+00:00",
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

describe("Policy Manager", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("opens Policy Manager and displays all indexed Policy Documents with metadata and open actions", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({ documents: [HANDBOOK_DOC, KITCHEN_DOC] });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    const openManagerButton = await screen.findByRole("button", {
      name: /Policy Manager/i,
    });
    fireEvent.click(openManagerButton);

    expect(
      await screen.findByRole("heading", { name: /Policy Manager/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Employee Handbook")).toBeInTheDocument();
    expect(screen.getByText("01_employee_handbook.pdf")).toBeInTheDocument();
    expect(screen.getByText(/6 pages/i)).toBeInTheDocument();
    expect(screen.getByText(/14 Policy Passages/i)).toBeInTheDocument();

    expect(screen.getByText("Kitchen & Food Safety")).toBeInTheDocument();
    expect(screen.getByText("02_kitchen_food_safety.pdf")).toBeInTheDocument();

    const documentLinks = screen.getAllByRole("link", {
      name: /Open Policy Document/i,
    });
    expect(documentLinks).toHaveLength(2);
    expect(documentLinks[0]).toHaveAttribute(
      "href",
      "/api/policies/documents/01_employee_handbook.pdf",
    );
    expect(documentLinks[1]).toHaveAttribute(
      "href",
      "/api/policies/documents/02_kitchen_food_safety.pdf",
    );

    const timeElements = document.querySelectorAll("time");
    expect(timeElements).toHaveLength(2);
    expect(timeElements[0]).toHaveAttribute(
      "dateTime",
      "2026-12-13T18:30:00+00:00",
    );
  });

  it("uploads a valid Policy Document via file picker and immediately syncs the Policy Manager list and Chat filter", async () => {
    const patioDoc: PolicyDocumentSummary = {
      document_id: "05_patio_safety",
      document_title: "Patio Safety Policy",
      filename: "05_patio_safety.pdf",
      page_count: 2,
      passage_count: 5,
      ingested_at: "2026-12-13T20:00:00+00:00",
    };

    let currentDocs: PolicyDocumentSummary[] = [HANDBOOK_DOC];
    let uploadCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({ documents: currentDocs });
      }
      if (url === "/api/policies/upload" && init?.method === "POST") {
        uploadCalls += 1;
        currentDocs = [HANDBOOK_DOC, patioDoc];
        return mockJsonResponse({ ...patioDoc, content_hash: "abc123" }, 201);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Policy Manager/i }),
    );
    await screen.findByText("Employee Handbook");

    const fileInput = screen.getByLabelText(/Upload Policy Document/i);
    const pdfFile = new File(["%PDF-1.4\nhello"], "05_patio_safety.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    expect(await screen.findByText("Patio Safety Policy")).toBeInTheDocument();
    expect(uploadCalls).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: /^Chat$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Filter Policy Documents/i }),
    );
    expect(
      screen.getByRole("checkbox", { name: /Patio Safety Policy/i }),
    ).toBeInTheDocument();
  });

  it("uploads a valid Policy Document via drag-and-drop onto the dropzone", async () => {
    const cateringDoc: PolicyDocumentSummary = {
      document_id: "06_catering",
      document_title: "Catering Guidelines",
      filename: "06_catering.pdf",
      page_count: 3,
      passage_count: 7,
      ingested_at: "2026-12-13T20:30:00+00:00",
    };

    let currentDocs: PolicyDocumentSummary[] = [HANDBOOK_DOC];
    let uploadCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({ documents: currentDocs });
      }
      if (url === "/api/policies/upload" && init?.method === "POST") {
        uploadCalls += 1;
        currentDocs = [HANDBOOK_DOC, cateringDoc];
        return mockJsonResponse(
          { ...cateringDoc, content_hash: "xyz789" },
          201,
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Policy Manager/i }),
    );
    await screen.findByText("Employee Handbook");

    const dropzone = screen.getByRole("region", {
      name: /Policy Document upload dropzone/i,
    });
    const droppedFile = new File(["%PDF-1.4\ncatering"], "06_catering.pdf", {
      type: "application/pdf",
    });
    fireEvent.dragOver(dropzone, { dataTransfer: { files: [droppedFile] } });
    fireEvent.drop(dropzone, { dataTransfer: { files: [droppedFile] } });

    expect(await screen.findByText("Catering Guidelines")).toBeInTheDocument();
    expect(uploadCalls).toBe(1);
  });

  it("rejects non-PDF and oversized uploads client-side without calling the upload endpoint", async () => {
    let uploadCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({ documents: [HANDBOOK_DOC] });
      }
      if (url === "/api/policies/upload") {
        uploadCalls += 1;
        return mockJsonResponse({ detail: "Should not be called" }, 400);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Policy Manager/i }),
    );
    await screen.findByText("Employee Handbook");

    const fileInput = screen.getByLabelText(/Upload Policy Document/i);

    const textFile = new File(["plain text"], "notes.txt", {
      type: "text/plain",
    });
    fireEvent.change(fileInput, { target: { files: [textFile] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Only PDF Policy Documents are supported/i,
    );

    const oversizedFile = new File(["%PDF-1.4"], "huge.pdf", {
      type: "application/pdf",
    });
    Object.defineProperty(oversizedFile, "size", {
      value: 25 * 1024 * 1024,
    });
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/20 MB/i);

    expect(uploadCalls).toBe(0);
  });

  it("confirms before deleting a Policy Document and removes it from the list and Chat filter immediately", async () => {
    let currentDocs: PolicyDocumentSummary[] = [HANDBOOK_DOC, KITCHEN_DOC];
    let deleteCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({ documents: currentDocs });
      }
      if (
        url === "/api/policies/02_kitchen_food_safety" &&
        init?.method === "DELETE"
      ) {
        deleteCalls += 1;
        currentDocs = [HANDBOOK_DOC];
        return mockJsonResponse({
          document_id: "02_kitchen_food_safety",
          filename: "02_kitchen_food_safety.pdf",
          deleted: true,
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    // Select Kitchen & Food Safety in the Chat filter first to verify pruning
    fireEvent.click(
      await screen.findByRole("button", { name: /Filter Policy Documents/i }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Kitchen & Food Safety/i }),
    );
    expect(
      screen.getByRole("button", {
        name: /Remove Kitchen & Food Safety filter/i,
      }),
    ).toBeInTheDocument();

    // Open Policy Manager and trigger Delete -> Cancel first
    fireEvent.click(screen.getByRole("button", { name: /Policy Manager/i }));
    const deleteButtons = await screen.findAllByRole("button", {
      name: /^Delete/i,
    });
    fireEvent.click(deleteButtons[1]);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("open");
    expect(within(dialog).getByText(/Kitchen & Food Safety/i)).toBeVisible();

    fireEvent.click(within(dialog).getByRole("button", { name: /Cancel/i }));
    expect(deleteCalls).toBe(0);
    expect(screen.getByText("Kitchen & Food Safety")).toBeInTheDocument();

    // Now trigger Delete -> Confirm
    fireEvent.click(deleteButtons[1]);
    const confirmDialog = screen.getByRole("dialog");
    fireEvent.click(
      within(confirmDialog).getByRole("button", {
        name: /Delete Policy Document/i,
      }),
    );

    await screen.findByText(/Removed "Kitchen & Food Safety"/i);
    expect(deleteCalls).toBe(1);
    expect(screen.queryByText("Kitchen & Food Safety")).not.toBeInTheDocument();
    expect(screen.getByText("Employee Handbook")).toBeInTheDocument();

    // Switching back to Chat shows the deleted document pruned from active filters
    fireEvent.click(screen.getByRole("button", { name: /^Chat$/i }));
    expect(
      screen.queryByRole("button", {
        name: /Remove Kitchen & Food Safety filter/i,
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("All Policies")).toBeInTheDocument();
  });

  it("re-indexes a single Policy Document or all Policy Documents and refreshes metadata", async () => {
    let currentDocs: PolicyDocumentSummary[] = [HANDBOOK_DOC, KITCHEN_DOC];
    let singleReindexCalls = 0;
    let allReindexCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return mockJsonResponse({ documents: currentDocs });
      }
      if (
        url === "/api/policies/01_employee_handbook/reindex" &&
        init?.method === "POST"
      ) {
        singleReindexCalls += 1;
        const updatedHandbook: PolicyDocumentSummary = {
          ...HANDBOOK_DOC,
          passage_count: 18,
          ingested_at: "2026-12-13T21:00:00+00:00",
        };
        currentDocs = [updatedHandbook, KITCHEN_DOC];
        return mockJsonResponse({ ...updatedHandbook, content_hash: "h1" });
      }
      if (url === "/api/policies/reindex" && init?.method === "POST") {
        allReindexCalls += 1;
        const updatedHandbook: PolicyDocumentSummary = {
          ...HANDBOOK_DOC,
          passage_count: 18,
          ingested_at: "2026-12-13T22:00:00+00:00",
        };
        const updatedKitchen: PolicyDocumentSummary = {
          ...KITCHEN_DOC,
          passage_count: 11,
          ingested_at: "2026-12-13T22:00:00+00:00",
        };
        currentDocs = [updatedHandbook, updatedKitchen];
        return mockJsonResponse({
          documents: [
            { ...updatedHandbook, content_hash: "h1" },
            { ...updatedKitchen, content_hash: "h2" },
          ],
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    render(<App />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Policy Manager/i }),
    );
    await screen.findByText(/14 Policy Passages/i);

    const singleButtons = screen.getAllByRole("button", {
      name: /^Re-index$/i,
    });
    fireEvent.click(singleButtons[0]);

    const policyList = screen.getByRole("list");
    expect(
      await within(policyList).findByText(/18 Policy Passages/i),
    ).toBeInTheDocument();
    expect(singleReindexCalls).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: /Re-index All/i }));

    expect(
      await within(policyList).findByText(/11 Policy Passages/i),
    ).toBeInTheDocument();
    expect(allReindexCalls).toBe(1);
  });
});
