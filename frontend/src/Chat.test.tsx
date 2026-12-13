import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "./App";

function createSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

function mockHealthyStatusResponse(): Response {
  return new Response(
    JSON.stringify({
      status: "ok",
      api: "ok",
      qdrant: { status: "connected", collections_count: 1 },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("Grounded single-turn policy chat", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("streams a grounded answer with clickable inline Citation pills that highlight and expand Citation cards", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockHealthyStatusResponse())
      .mockResolvedValueOnce(
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "How much notice for planned vacation?",
            citations: [
              {
                index: 1,
                document_id: "01_employee_handbook",
                document_title: "Employee Handbook (2026 Edition)",
                filename: "01_employee_handbook.pdf",
                section_heading: "3. Attendance and Planned Time-Off Requests",
                page_number: 2,
                text: "For planned vacation or unpaid personal time off, staff must submit a written request at least 14 calendar days in advance.",
                score: 0.92,
              },
            ],
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "Planned vacation requires ",
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "14 calendar days written notice [1].",
          })}\n\n`,
          "event: done\ndata: {}\n\n",
        ]),
      );

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "How much notice for planned vacation?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(
      await screen.findByText(/14 calendar days written notice/i),
    ).toBeInTheDocument();

    const citationPill = screen.getByRole("button", {
      name: /view citation 1/i,
    });
    fireEvent.click(citationPill);

    const citationCard = screen.getByTestId("citation-card-1");
    expect(citationCard).toHaveAttribute("open");
    expect(citationCard).toHaveAttribute("data-highlighted", "true");

    expect(
      within(citationCard).getByText(/employee handbook \(2026 edition\)/i),
    ).toBeInTheDocument();
    expect(
      within(citationCard).getByText(
        /3\. attendance and planned time-off requests/i,
      ),
    ).toBeInTheDocument();
    expect(within(citationCard).getByText(/page 2/i)).toBeInTheDocument();
    expect(
      within(citationCard).getByText(
        /staff must submit a written request at least 14 calendar days in advance/i,
      ),
    ).toBeInTheDocument();

    const openLink = within(citationCard).getByRole("link", {
      name: /open policy document/i,
    });
    expect(openLink).toHaveAttribute(
      "href",
      "/api/policies/documents/01_employee_handbook.pdf",
    );

    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/chat",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("supports citing and comparing two conflicting Policy Passages simultaneously", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockHealthyStatusResponse())
      .mockResolvedValueOnce(
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "How many days notice for vacation?",
            citations: [
              {
                index: 1,
                document_id: "01_employee_handbook",
                document_title: "Employee Handbook",
                filename: "01_employee_handbook.pdf",
                section_heading: "3. Attendance",
                page_number: 1,
                text: "Submit written requests 14 calendar days in advance.",
                score: 0.9,
              },
              {
                index: 2,
                document_id: "02_scheduling_policy",
                document_title: "Scheduling & Time-Off Policy",
                filename: "02_scheduling_policy.pdf",
                section_heading: "2. Vacation Notice",
                page_number: 2,
                text: "Submit written requests 21 calendar days in advance.",
                score: 0.88,
              },
            ],
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "Conflict flagged: Handbook says 14 days [1] while Scheduling Policy says 21 days [2]. Please confirm with management.",
          })}\n\n`,
          "event: done\ndata: {}\n\n",
        ]),
      );

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "How many days notice for vacation?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(await screen.findByText(/conflict flagged/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /view citation 1/i }));
    fireEvent.click(screen.getByRole("button", { name: /view citation 2/i }));

    expect(screen.getByTestId("citation-card-1")).toHaveAttribute("open");
    expect(screen.getByTestId("citation-card-2")).toHaveAttribute("open");
  });

  it("displays an honest refusal without irrelevant Citation cards when policies do not cover the question", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockHealthyStatusResponse())
      .mockResolvedValueOnce(
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "What is the cryptocurrency bonus policy?",
            citations: [
              {
                index: 1,
                document_id: "01_employee_handbook",
                document_title: "Employee Handbook",
                filename: "01_employee_handbook.pdf",
                section_heading: "4. Dress Code",
                page_number: 1,
                text: "Closed-toe non-slip shoes are required.",
                score: 0.25,
              },
            ],
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "The indexed Policy Documents do not cover this topic. Please confirm with management.",
          })}\n\n`,
          "event: done\ndata: {}\n\n",
        ]),
      );

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "What is the cryptocurrency bonus policy?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(
      await screen.findByText(/indexed policy documents do not cover/i),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("citation-card-1")).not.toBeInTheDocument();
  });

  it("displays a friendly error message when the chat stream emits an error event", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockHealthyStatusResponse())
      .mockResolvedValueOnce(
        createSseResponse([
          `event: error\ndata: ${JSON.stringify({
            message: "Unable to generate answer: Upstream service unavailable",
          })}\n\n`,
        ]),
      );

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "What is the dress code?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/unable to generate answer/i);
  });
});
