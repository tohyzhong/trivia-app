import "@testing-library/jest-dom";
import React from "react";
import { vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";

ModuleRegistry.registerModules([AllCommunityModule]);

export const renderWithProviders = (page = <AdminApprovalDashboard />) => {
  render(
    <Provider store={store}>
      <MemoryRouter>{page}</MemoryRouter>
    </Provider>
  );
};

export const mockClassicQuestions = [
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

export const waitingClassic = {
  ...mockClassicQuestions[0],
  category: "General"
};

export const mockKnowledgeQuestions = [
  {
    _id: "1",
    question: "image.jpg",
    correctOption: "Earth",
    difficulty: 2,
    createdBy: "user2",
    type: "knowledge"
  }
];

export const json = (body) => ({ ok: true, json: async () => body });

export const failure = (message, status = 500) => ({
  ok: false,
  status,
  json: async () => ({ message })
});

export const queueOf = (questions, categories = ["General"]) =>
  json({ questions, categories });

export const callsTo = (path) =>
  global.fetch.mock.calls.filter(([url]) => url.includes(path));

/** The dashboard on a waiting queue; each of `replies` answers one later request. */
export const openQueue = async (questions, ...replies) => {
  global.fetch = vi.fn().mockResolvedValueOnce(queueOf(questions));
  replies.forEach((reply) => global.fetch.mockResolvedValueOnce(reply));
  renderWithProviders();
  // The grid mounts first: more than the default second on a busy machine.
  await screen.findByText(questions[0].question, undefined, { timeout: 5000 });
};

export const signInAdmin = () => {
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
};
