import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act
} from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";

ModuleRegistry.registerModules([AllCommunityModule]);

const renderWithProviders = () => {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <AdminApprovalDashboard />
      </MemoryRouter>
    </Provider>
  );
};

const mockClassicQuestions = [
  {
    _id: "2",
    question: "What is 2 + 2?",
    options: ["1", "2", "3", "4"],
    correctOption: 4,
    explanation: "2 + 2 = 4",
    difficulty: 1,
    createdBy: "user1",
    type: "classic"
  }
];

describe("AdminApprovalDashboard queues longer than one page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    store.dispatch(
      setUser({
        username: "testuser",
        email: "test@test.com",
        verified: true,
        chatBan: false,
        gameBan: false,
        role: "admin"
      })
    );
  });

  const secondPage = [
    { ...mockClassicQuestions[0], _id: "9", question: "What is 3 + 3?" }
  ];
  const queue = (questions, total) => ({
    ok: true,
    json: () =>
      Promise.resolve({
        questions,
        categories: ["General"],
        page: 1,
        pages: 2,
        total
      })
  });

  it("shows how many questions are waiting, not only the ones loaded", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(queue(mockClassicQuestions, 51));

    await renderWithProviders();

    expect(
      await screen.findByText("51 waiting for review")
    ).toBeInTheDocument();
  });

  it("loads the next questions when the moderator has cleared the loaded ones", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(queue(mockClassicQuestions, 2))
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce(queue(secondPage, 1));

    await renderWithProviders();
    await screen.findByText("What is 2 + 2?");
    fireEvent.click(screen.getByText("Reject"));
    fireEvent.click(await screen.findByTestId("reject-button"));

    expect(await screen.findByText("What is 3 + 3?")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenLastCalledWith(
      expect.stringContaining("/api/questions/fetch-classic"),
      expect.anything()
    );
    expect(screen.getByText("1 waiting for review")).toBeInTheDocument();
  });

  it("says the queue is empty when the last waiting question is cleared", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(queue(mockClassicQuestions, 1))
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await renderWithProviders();
    await screen.findByText("What is 2 + 2?");
    fireEvent.click(screen.getByText("Reject"));
    fireEvent.click(await screen.findByTestId("reject-button"));

    expect(
      await screen.findByText("You have no unapproved questions.")
    ).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("loads the next questions when two approvals on the last two loaded questions finish together", async () => {
    const second = {
      ...mockClassicQuestions[0],
      _id: "3",
      question: "What is 3 + 3?",
      category: "General"
    };
    const nextPage = [
      { ...mockClassicQuestions[0], _id: "9", question: "What is 5 + 5?" }
    ];
    const answers = [];
    const slow = () => new Promise((resolve) => answers.push(resolve));
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        queue(
          [{ ...mockClassicQuestions[0], category: "General" }, second],
          102
        )
      )
      .mockReturnValueOnce(slow())
      .mockReturnValueOnce(slow())
      .mockResolvedValueOnce(queue(nextPage, 100));

    await renderWithProviders();
    await screen.findByText("What is 3 + 3?");
    fireEvent.click(screen.getAllByText("Approve")[0]);
    // The grid redraws its cells after the first click: take the second button from the new ones.
    fireEvent.click(screen.getAllByText("Approve")[1]);
    await waitFor(() => expect(answers).toHaveLength(2));

    await act(async () => answers[0]({ ok: true, json: async () => ({}) }));
    await act(async () => answers[1]({ ok: true, json: async () => ({}) }));

    expect(await screen.findByText("What is 5 + 5?")).toBeInTheDocument();
    expect(screen.getByText("100 waiting for review")).toBeInTheDocument();
    expect(
      global.fetch.mock.calls.filter(([url]) => url.includes("/fetch-classic"))
    ).toHaveLength(2);
  });
});
