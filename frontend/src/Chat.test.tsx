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

function createControllableSseResponse(): {
  response: Response;
  push: (chunk: string) => void;
  close: () => void;
} {
  const encoder = new TextEncoder();
  let streamController: ReadableStreamDefaultController<Uint8Array> | null =
    null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
    },
  });
  return {
    response: new Response(stream, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    }),
    push(chunk: string) {
      streamController?.enqueue(encoder.encode(chunk));
    },
    close() {
      streamController?.close();
    },
  };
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

function mockPoliciesResponse(documents: unknown[] = []): Response {
  return new Response(JSON.stringify({ documents }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockAppFetch(
  chatResponses: Response[] = [],
  options?: {
    policies?: unknown[];
    policiesResponse?: Response;
    onChatRequest?: (body: {
      messages: Array<{ role: string; content: string }>;
      document_ids?: string[];
    }) => void;
  },
) {
  const queue = [...chatResponses];
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return mockHealthyStatusResponse();
      }
      if (url === "/api/policies") {
        return (
          options?.policiesResponse ??
          mockPoliciesResponse(options?.policies ?? [])
        );
      }
      if (url === "/api/chat") {
        if (options?.onChatRequest) {
          const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
            messages: Array<{ role: string; content: string }>;
            document_ids?: string[];
          };
          options.onChatRequest(parsedBody);
        }
        const next = queue.shift();
        if (!next) {
          throw new Error("Unexpected extra /api/chat request");
        }
        return next;
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
}

describe("Grounded policy chat", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("streams a grounded answer with clickable inline Citation pills that highlight and expand Citation cards", async () => {
    const fetchSpy = mockAppFetch([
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
    ]);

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
    mockAppFetch([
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
    ]);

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
    mockAppFetch([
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
    ]);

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
    expect(
      screen.queryByRole("region", { name: /grounded citations/i }),
    ).not.toBeInTheDocument();
  });

  it("displays a friendly error message when the chat stream emits an error event", async () => {
    mockAppFetch([
      createSseResponse([
        `event: error\ndata: ${JSON.stringify({
          message: "Unable to generate answer: Upstream service unavailable",
        })}\n\n`,
      ]),
    ]);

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
    const fetchSpy = mockAppFetch([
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
    ]);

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
    const fetchSpy = mockAppFetch([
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
    ]);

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
    mockAppFetch([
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
    ]);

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

  it("defaults to All Policies, lets staff select and clear Policy Document filters, and sends selected document_ids", async () => {
    const samplePolicies = [
      {
        document_id: "01_employee_handbook",
        document_title: "Employee Handbook",
        filename: "01_employee_handbook.pdf",
        page_count: 3,
        passage_count: 8,
        ingested_at: "2026-12-01T12:00:00Z",
      },
      {
        document_id: "02_scheduling_policy",
        document_title: "Scheduling & Time-Off Policy",
        filename: "02_scheduling_policy.pdf",
        page_count: 2,
        passage_count: 5,
        ingested_at: "2026-12-01T12:00:00Z",
      },
      {
        document_id: "03_food_safety",
        document_title: "Kitchen & Food Safety Policy",
        filename: "03_food_safety.pdf",
        page_count: 4,
        passage_count: 10,
        ingested_at: "2026-12-01T12:00:00Z",
      },
    ];

    const chatCalls: Array<{
      messages: Array<{ role: string; content: string }>;
      document_ids?: string[];
    }> = [];

    const makeVacationResponse = (query: string) =>
      createSseResponse([
        `event: meta\ndata: ${JSON.stringify({
          query,
          citations: [
            {
              index: 1,
              document_id: "02_scheduling_policy",
              document_title: "Scheduling & Time-Off Policy",
              filename: "02_scheduling_policy.pdf",
              section_heading: "1. Vacation Notice",
              page_number: 1,
              text: "Staff must submit written vacation notice 21 calendar days in advance.",
              score: 0.94,
            },
          ],
        })}\n\n`,
        `event: token\ndata: ${JSON.stringify({
          text: "Planned vacation requires 21 calendar days notice [1].",
        })}\n\n`,
        "event: done\ndata: {}\n\n",
      ]);

    mockAppFetch(
      [
        makeVacationResponse("How much notice for planned vacation?"),
        makeVacationResponse("What about shift meals?"),
      ],
      {
        policies: samplePolicies,
        onChatRequest: (body) => {
          chatCalls.push(body);
        },
      },
    );

    render(<App />);
    await screen.findByText(/api connected/i);

    expect(screen.getByText(/all policies/i)).toBeInTheDocument();

    const filterTrigger = await screen.findByRole("button", {
      name: /filter policy documents/i,
    });
    expect(filterTrigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(filterTrigger);
    expect(filterTrigger).toHaveAttribute("aria-expanded", "true");

    const schedulingCheckbox = screen.getByLabelText(
      /scheduling & time-off policy/i,
    );
    const safetyCheckbox = screen.getByLabelText(
      /kitchen & food safety policy/i,
    );
    fireEvent.click(schedulingCheckbox);
    fireEvent.click(safetyCheckbox);

    expect(
      screen.getByRole("button", {
        name: /remove scheduling & time-off policy filter/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /remove kitchen & food safety policy filter/i,
      }),
    ).toBeInTheDocument();

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "How much notice for planned vacation?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(
      await screen.findByText(/21 calendar days notice/i),
    ).toBeInTheDocument();
    expect(chatCalls).toHaveLength(1);
    expect(chatCalls[0].document_ids).toEqual([
      "02_scheduling_policy",
      "03_food_safety",
    ]);

    fireEvent.click(
      screen.getByRole("button", {
        name: /remove kitchen & food safety policy filter/i,
      }),
    );
    expect(
      screen.queryByRole("button", {
        name: /remove kitchen & food safety policy filter/i,
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /clear filters/i }));
    expect(screen.getByText(/all policies/i)).toBeInTheDocument();

    fireEvent.change(input, {
      target: { value: "What about shift meals?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    await screen.findByText("What about shift meals?");
    expect(chatCalls).toHaveLength(2);
    expect(chatCalls[1].document_ids).toBeUndefined();
  });

  it("shows a visible warning when loading Policy Documents for filtering fails", async () => {
    mockAppFetch([], {
      policiesResponse: new Response(
        JSON.stringify({ detail: "Qdrant unavailable" }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      ),
    });

    render(<App />);
    await screen.findByText(/api connected/i);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      /unable to load policy documents for filtering/i,
    );
  });

  it("shows distinct loading phases, skeleton placeholders, and streaming feedback until completion", async () => {
    const controllable = createControllableSseResponse();
    mockAppFetch([controllable.response]);

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "What is the vacation notice policy?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    // Phase 1: Retrieving Policy Passages
    expect(
      await screen.findByText(/searching policy passages/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: /waiting for policy answer/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /searching\.\.\./i }),
    ).toBeDisabled();

    // Phase 2: Meta received, waiting for first token (Drafting)
    controllable.push(
      `event: meta\ndata: ${JSON.stringify({
        query: "What is the vacation notice policy?",
        citations: [
          {
            index: 1,
            document_id: "01_employee_handbook",
            document_title: "Employee Handbook",
            filename: "01_employee_handbook.pdf",
            section_heading: "3. Attendance",
            page_number: 2,
            text: "Submit written requests 14 calendar days in advance.",
            score: 0.9,
          },
        ],
      })}\n\n`,
    );

    expect(
      await screen.findByText(/drafting grounded answer/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: /waiting for policy answer/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /drafting\.\.\./i }),
    ).toBeDisabled();

    // Phase 3: First token arrives (Streaming)
    controllable.push(
      `event: token\ndata: ${JSON.stringify({
        text: "Vacation requests require 14 calendar days notice [1].",
      })}\n\n`,
    );

    expect(
      await screen.findByText(
        /vacation requests require 14 calendar days notice/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: /waiting for policy answer/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/streaming grounded answer/i)).toBeInTheDocument();

    // Phase 4: Complete
    controllable.push("event: done\ndata: {}\n\n");
    controllable.close();

    await screen.findByRole("button", { name: /^ask$/i });
    expect(
      screen.queryByText(/streaming grounded answer/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: /waiting for policy answer/i }),
    ).not.toBeInTheDocument();
  });

  it("clears the loading placeholder cleanly when an error occurs during retrieval", async () => {
    const controllable = createControllableSseResponse();
    mockAppFetch([controllable.response]);

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "What is the dress code?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(
      await screen.findByRole("status", { name: /waiting for policy answer/i }),
    ).toBeInTheDocument();

    controllable.push(
      `event: error\ndata: ${JSON.stringify({
        message: "Unable to retrieve Policy Passages: Qdrant timeout",
      })}\n\n`,
    );
    controllable.close();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to retrieve policy passages/i,
    );
    expect(
      screen.queryByRole("status", { name: /waiting for policy answer/i }),
    ).not.toBeInTheDocument();
  });

  it("renders Grounded Citations in a separate region outside the assistant answer card", async () => {
    mockAppFetch([
      createSseResponse([
        `event: meta\ndata: ${JSON.stringify({
          query: "When do staff qualify for a shift meal?",
          citations: [
            {
              index: 1,
              document_id: "01_employee_handbook",
              document_title: "Employee Handbook",
              filename: "01_employee_handbook.pdf",
              section_heading: "5. Staff Meals",
              page_number: 3,
              text: "Team members working a shift of 5 hours or longer receive one complimentary meal.",
              score: 0.93,
            },
          ],
        })}\n\n`,
        `event: token\ndata: ${JSON.stringify({
          text: "Staff working 5 hours or longer receive one complimentary meal [1].",
        })}\n\n`,
        "event: done\ndata: {}\n\n",
      ]),
    ]);

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "When do staff qualify for a shift meal?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(
      await screen.findByText(/staff working 5 hours or longer/i),
    ).toBeInTheDocument();

    const answerCard = screen.getByRole("article");
    const citationsTray = screen.getByRole("region", {
      name: /grounded citations \(1\)/i,
    });
    expect(answerCard.contains(citationsTray)).toBe(false);

    fireEvent.click(
      within(answerCard).getByRole("button", { name: /view citation 1/i }),
    );
    const citationCard = within(citationsTray).getByTestId("citation-card-1");
    expect(citationCard).toHaveAttribute("open");
    expect(citationCard).toHaveAttribute("data-highlighted", "true");
  });

  it("defers the Citations tray until completion, shows only cited Policy Passages, and renumbers them sequentially", async () => {
    const controllable = createControllableSseResponse();
    mockAppFetch([controllable.response]);

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "What are the opening checklist and shift meal rules?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    controllable.push(
      `event: meta\ndata: ${JSON.stringify({
        query: "What are the opening checklist and shift meal rules?",
        citations: [
          {
            index: 1,
            document_id: "01_employee_handbook",
            document_title: "Employee Handbook",
            filename: "01_employee_handbook.pdf",
            section_heading: "1. Dress Code",
            page_number: 1,
            text: "Closed-toe non-slip black shoes are required.",
            score: 0.72,
          },
          {
            index: 2,
            document_id: "01_employee_handbook",
            document_title: "Employee Handbook",
            filename: "01_employee_handbook.pdf",
            section_heading: "5. Staff Meals",
            page_number: 3,
            text: "Shifts of 5 hours or longer include one complimentary meal.",
            score: 0.85,
          },
          {
            index: 3,
            document_id: "04_opening_closing",
            document_title: "Opening & Closing Procedures",
            filename: "04_opening_closing.pdf",
            section_heading: "1. Morning Opening",
            page_number: 1,
            text: "Unlock the back service door and log refrigerator temperatures by 8:30 AM.",
            score: 0.91,
          },
          {
            index: 4,
            document_id: "03_food_safety",
            document_title: "Food Safety Standards",
            filename: "03_food_safety.pdf",
            section_heading: "4. Allergens",
            page_number: 2,
            text: "Use dedicated purple cutting boards for allergen-free prep.",
            score: 0.61,
          },
        ],
      })}\n\n`,
    );

    await screen.findByText(/drafting grounded answer/i);
    expect(
      screen.queryByRole("region", { name: /grounded citations/i }),
    ).not.toBeInTheDocument();

    // First token cites passage [3] -> progressively remapped to [1] while tray remains hidden
    controllable.push(
      `event: token\ndata: ${JSON.stringify({
        text: "Log refrigerator temperatures by 8:30 AM [3]. ",
      })}\n\n`,
    );

    expect(
      await screen.findByText(/log refrigerator temperatures by 8:30 am/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /view citation 1/i }),
    ).toHaveTextContent("[1]");
    expect(
      screen.queryByRole("region", { name: /grounded citations/i }),
    ).not.toBeInTheDocument();

    // Second token cites passage [2] -> remapped to [2], then complete
    controllable.push(
      `event: token\ndata: ${JSON.stringify({
        text: "Shifts of 5+ hours include one complimentary meal [2].",
      })}\n\n`,
    );
    controllable.push("event: done\ndata: {}\n\n");
    controllable.close();

    const citationsTray = await screen.findByRole("region", {
      name: /grounded citations \(2\)/i,
    });
    expect(
      within(citationsTray).queryByText(/dress code/i),
    ).not.toBeInTheDocument();
    expect(
      within(citationsTray).queryByText(/allergens/i),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /view citation 1/i }));
    const firstCard = within(citationsTray).getByTestId("citation-card-1");
    expect(firstCard).toHaveAttribute("open");
    expect(firstCard).toHaveAttribute("data-highlighted", "true");
    expect(
      within(firstCard).getByText(/opening & closing procedures/i),
    ).toBeInTheDocument();
    expect(
      within(firstCard).getByText(/unlock the back service door/i),
    ).toBeInTheDocument();

    const secondCard = within(citationsTray).getByTestId("citation-card-2");
    expect(within(secondCard).getByText(/staff meals/i)).toBeInTheDocument();
    expect(
      within(citationsTray).queryByTestId("citation-card-3"),
    ).not.toBeInTheDocument();
  });

  it("filters and sequentially renumbers Citations on pre-existing turns restored from localStorage", async () => {
    window.localStorage.setItem(
      "shellys-policies:chat-history:v1",
      JSON.stringify([
        {
          id: "legacy-turn-1",
          question: "When must refrigerator temperatures be logged?",
          answer:
            "Refrigerator temperatures must be logged by 8:30 AM before service [3].",
          status: "complete",
          errorMessage: null,
          citations: [
            {
              index: 1,
              document_id: "01_employee_handbook",
              document_title: "Employee Handbook",
              filename: "01_employee_handbook.pdf",
              section_heading: "1. Dress Code",
              page_number: 1,
              text: "Closed-toe non-slip black shoes are required.",
              score: 0.5,
            },
            {
              index: 2,
              document_id: "01_employee_handbook",
              document_title: "Employee Handbook",
              filename: "01_employee_handbook.pdf",
              section_heading: "5. Staff Meals",
              page_number: 3,
              text: "Shifts of 5 hours or longer include one complimentary meal.",
              score: 0.6,
            },
            {
              index: 3,
              document_id: "04_opening_closing",
              document_title: "Opening & Closing Procedures",
              filename: "04_opening_closing.pdf",
              section_heading: "1. Morning Opening",
              page_number: 1,
              text: "Log refrigerator temperatures by 8:30 AM before service.",
              score: 0.92,
            },
          ],
        },
      ]),
    );

    mockAppFetch([]);
    render(<App />);
    await screen.findByText(/api connected/i);

    const citationsTray = screen.getByRole("region", {
      name: /grounded citations \(1\)/i,
    });
    expect(
      screen.getByRole("button", { name: /view citation 1/i }),
    ).toHaveTextContent("[1]");
    expect(
      screen.queryByRole("button", { name: /view citation 3/i }),
    ).not.toBeInTheDocument();

    const firstCard = within(citationsTray).getByTestId("citation-card-1");
    expect(
      within(firstCard).getByText(/opening & closing procedures/i),
    ).toBeInTheDocument();
    expect(
      within(citationsTray).queryByText(/dress code/i),
    ).not.toBeInTheDocument();
  });

  it("shows a friendly model-busy notice and Relevant Policy Passages tray for manual review when the model is overloaded", async () => {
    const chatCalls: Array<{
      messages: Array<{ role: string; content: string }>;
    }> = [];

    mockAppFetch(
      [
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "How many days notice for planned vacation?",
            citations: [
              {
                index: 1,
                document_id: "01_employee_handbook",
                document_title: "Employee Handbook",
                filename: "01_employee_handbook.pdf",
                section_heading: "3. Attendance",
                page_number: 2,
                text: "Submit written requests 14 calendar days in advance.",
                score: 0.9,
              },
              {
                index: 2,
                document_id: "02_scheduling_policy",
                document_title: "Scheduling & Time-Off Policy",
                filename: "02_scheduling_policy.pdf",
                section_heading: "2. Vacation Notice",
                page_number: 1,
                text: "Submit written requests 21 calendar days in advance.",
                score: 0.87,
              },
            ],
          })}\n\n`,
          `event: error\ndata: ${JSON.stringify({
            code: "model_busy",
            message:
              "The policy assistant model service is currently busy. Please try again in a moment — in the meantime, you can manually review the relevant Policy Passages and Policy Documents below.",
          })}\n\n`,
        ]),
        createSseResponse([
          `event: meta\ndata: ${JSON.stringify({
            query: "What is the dress code?",
            citations: [],
          })}\n\n`,
          `event: token\ndata: ${JSON.stringify({
            text: "The indexed Policy Documents do not cover this topic.",
          })}\n\n`,
          "event: done\ndata: {}\n\n",
        ]),
      ],
      {
        onChatRequest: (body) => {
          chatCalls.push(body);
        },
      },
    );

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, {
      target: { value: "How many days notice for planned vacation?" },
    });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/model service is currently busy/i);
    expect(
      screen.queryByRole("status", { name: /waiting for policy answer/i }),
    ).not.toBeInTheDocument();

    const answerCard = screen.getByRole("article");
    const fallbackTray = screen.getByRole("region", {
      name: /relevant policy passages \(2\)/i,
    });
    expect(answerCard.contains(fallbackTray)).toBe(false);

    const firstCard = within(fallbackTray).getByTestId("citation-card-1");
    expect(
      within(firstCard).getByText(/employee handbook/i),
    ).toBeInTheDocument();
    fireEvent.click(firstCard.querySelector("summary") as HTMLElement);
    expect(
      within(firstCard).getByText(
        /submit written requests 14 calendar days in advance/i,
      ),
    ).toBeInTheDocument();
    expect(
      within(firstCard).getByRole("link", { name: /open policy document/i }),
    ).toHaveAttribute(
      "href",
      "/api/policies/documents/01_employee_handbook.pdf",
    );

    const secondCard = within(fallbackTray).getByTestId("citation-card-2");
    expect(
      within(secondCard).getByText(/scheduling & time-off policy/i),
    ).toBeInTheDocument();

    // Subsequent turn excludes the model-busy error turn from prior history
    fireEvent.change(input, { target: { value: "What is the dress code?" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await screen.findByText(/indexed policy documents do not cover/i);

    expect(chatCalls).toHaveLength(2);
    expect(chatCalls[1].messages).toEqual([
      { role: "user", content: "What is the dress code?" },
    ]);
  });

  it("keeps the Policy Passages tray hidden on non-busy errors even after meta passages arrive", async () => {
    mockAppFetch([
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
              text: "Closed-toe non-slip black shoes are required.",
              score: 0.9,
            },
          ],
        })}\n\n`,
        `event: error\ndata: ${JSON.stringify({
          message: "Unable to generate answer: Invalid API key",
        })}\n\n`,
      ]),
    ]);

    render(<App />);
    await screen.findByText(/api connected/i);

    const input = screen.getByLabelText(/ask a workplace policy question/i);
    fireEvent.change(input, { target: { value: "What is the dress code?" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /invalid api key/i,
    );
    expect(
      screen.queryByRole("region", { name: /relevant policy passages/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: /grounded citations/i }),
    ).not.toBeInTheDocument();
  });
});
