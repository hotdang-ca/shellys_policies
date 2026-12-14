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

describe("Grounded policy chat", () => {
  afterEach(() => {
    window.localStorage.clear();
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

  it("displays starter policy questions when empty and submits immediately when clicked", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockHealthyStatusResponse())
      .mockResolvedValueOnce(
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "How many days notice is required for planned vacation?",
            citations: [
              {
                index: 1,
                document_id: "01_employee_handbook",
                document_title: "Employee Handbook",
                filename: "01_employee_handbook.pdf",
                section_heading: "3. Attendance",
                page_number: 1,
                text: "Staff must submit written notice at least 14 calendar days in advance.",
                score: 0.91,
              },
            ],
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "Planned vacation requires 14 calendar days written notice [1].",
          })}\n\n`,
          "event: done\ndata: {}\n\n",
        ]),
      );

    render(<App />);
    await screen.findByText(/api connected/i);

    const starterSection = screen.getByRole("region", {
      name: /starter policy questions/i,
    });
    const starterButtons = within(starterSection).getAllByRole("button");
    expect(starterButtons.length).toBeGreaterThanOrEqual(3);
    expect(starterButtons.length).toBeLessThanOrEqual(4);

    const firstPromptText = starterButtons[0].textContent?.trim() ?? "";
    fireEvent.click(starterButtons[0]);

    expect(
      await screen.findByText(/14 calendar days written notice/i),
    ).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/chat",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          messages: [{ role: "user", content: firstPromptText }],
        }),
      }),
    );
  });

  it("preserves prior turns in the thread and sends multi-turn history on follow-up questions", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockHealthyStatusResponse())
      .mockResolvedValueOnce(
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "What are the benefits for full-time staff?",
            citations: [
              {
                index: 1,
                document_id: "01_employee_handbook",
                document_title: "Employee Handbook",
                filename: "01_employee_handbook.pdf",
                section_heading: "2. Employment Classifications",
                page_number: 1,
                text: "Full-Time Staff receive extended health benefits after probation.",
                score: 0.93,
              },
            ],
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "Full-Time Staff qualify for extended health benefits after probation [1].",
          })}\n\n`,
          "event: done\ndata: {}\n\n",
        ]),
      )
      .mockResolvedValueOnce(
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "What benefits apply to part-time staff?",
            citations: [
              {
                index: 1,
                document_id: "01_employee_handbook",
                document_title: "Employee Handbook",
                filename: "01_employee_handbook.pdf",
                section_heading: "2. Employment Classifications",
                page_number: 1,
                text: "Part-Time Staff are eligible for statutory holiday pay and shift meals.",
                score: 0.91,
              },
            ],
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "Part-Time Staff qualify for statutory holiday pay and shift meals [1].",
          })}\n\n`,
          "event: done\ndata: {}\n\n",
        ]),
      );

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "What are the benefits for full-time staff?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(
      await screen.findByText(
        /full-time staff qualify for extended health benefits/i,
      ),
    ).toBeInTheDocument();

    fireEvent.change(input, {
      target: { value: "What about part-time staff?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(
      await screen.findByText(
        /part-time staff qualify for statutory holiday pay/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/full-time staff qualify for extended health benefits/i),
    ).toBeInTheDocument();

    expect(fetchSpy).toHaveBeenLastCalledWith(
      "/api/chat",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: "What are the benefits for full-time staff?",
            },
            {
              role: "assistant",
              content:
                "Full-Time Staff qualify for extended health benefits after probation [1].",
            },
            { role: "user", content: "What about part-time staff?" },
          ],
        }),
      }),
    );
  });

  it("persists the conversation across refreshes via localStorage and clears it on New Chat", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockHealthyStatusResponse())
      .mockResolvedValueOnce(
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "What is the dress code?",
            citations: [
              {
                index: 1,
                document_id: "01_employee_handbook",
                document_title: "Employee Handbook",
                filename: "01_employee_handbook.pdf",
                section_heading: "4. Dress Code",
                page_number: 1,
                text: "Closed-toe non-slip black shoes are mandatory.",
                score: 0.9,
              },
            ],
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "All staff must wear closed-toe non-slip black shoes [1].",
          })}\n\n`,
          "event: done\ndata: {}\n\n",
        ]),
      )
      .mockResolvedValueOnce(mockHealthyStatusResponse())
      .mockResolvedValueOnce(mockHealthyStatusResponse());

    const firstRender = render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "What is the dress code?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(
      await screen.findByText(
        /all staff must wear closed-toe non-slip black shoes/i,
      ),
    ).toBeInTheDocument();

    firstRender.unmount();

    const secondRender = render(<App />);
    await screen.findByText(/api connected/i);

    expect(screen.getByText("What is the dress code?")).toBeInTheDocument();
    expect(
      screen.getByText(/all staff must wear closed-toe non-slip black shoes/i),
    ).toBeInTheDocument();

    const newChatButton = screen.getByRole("button", { name: /new chat/i });
    fireEvent.click(newChatButton);

    expect(
      screen.queryByText("What is the dress code?"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: /starter policy questions/i }),
    ).toBeInTheDocument();

    secondRender.unmount();

    render(<App />);
    await screen.findByText(/api connected/i);
    expect(
      screen.queryByText("What is the dress code?"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: /starter policy questions/i }),
    ).toBeInTheDocument();
  });
});
