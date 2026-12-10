import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { setError } from "../../src/redux/errorSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";

ModuleRegistry.registerModules([AllCommunityModule]);

vi.mock("../../src/redux/errorSlice", async () => {
  const actual = await vi.importActual("../../src/redux/errorSlice");
  return {
    ...actual,
    setError: vi.fn((payload) => ({ type: "error/setError", payload }))
  };
});

const pending = {
  _id: "2",
  question: "What is 2 + 2?",
  options: ["1", "2", "3", "4"],
  correctOption: 4,
  explanation: "2 + 2 = 4",
  category: "General",
  difficulty: 1,
  createdBy: "user1",
  type: "classic"
};

const json = (body) => ({ ok: true, json: async () => body });
const refusal = (status, message) => ({
  ok: false,
  status,
  json: async () => ({ message })
});

const queue = json({ questions: [pending], categories: ["General"] });

const open = async (...replies) => {
  global.fetch = vi.fn().mockResolvedValueOnce(queue);
  replies.forEach((reply) => global.fetch.mockResolvedValueOnce(reply));
  render(
    <Provider store={store}>
      <MemoryRouter>
        <AdminApprovalDashboard />
      </MemoryRouter>
    </Provider>
  );
  await screen.findByText("What is 2 + 2?");
};

const shownError = (message) =>
  expect(setError).toHaveBeenCalledWith({
    errorMessage: message,
    success: false
  });

const openEditor = async () => {
  fireEvent.click(screen.getByText("What is 2 + 2?"));
  fireEvent.click(await screen.findByText(/Edit/));
  return screen.findByText("Save");
};

describe("a moderation the server refuses", () => {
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

  it("shows the server message for an approval and keeps the question listed", async () => {
    await open(refusal(409, "This question was already moderated."));
    fireEvent.change(document.querySelector(".category-select"), {
      target: { value: "General" }
    });

    fireEvent.click(screen.getByText("Approve"));

    await waitFor(() => shownError("This question was already moderated."));
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
  });

  it("shows the server message for a rejection and keeps the question listed", async () => {
    await open(refusal(409, "This question was already moderated."));
    fireEvent.click(screen.getByText("Reject"));
    fireEvent.click(await screen.findByTestId("reject-button"));

    await waitFor(() => shownError("This question was already moderated."));
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
  });

  it("shows the server message for an edit and never reports it saved", async () => {
    await open(
      refusal(400, "The correct option must be a whole number from 1 to 4.")
    );
    const save = await openEditor();

    fireEvent.click(save);

    await waitFor(() =>
      shownError("The correct option must be a whole number from 1 to 4.")
    );
    expect(setError).not.toHaveBeenCalledWith({
      errorMessage: "Saved successfully!",
      success: true
    });
    expect(screen.getByText("Save")).toBeInTheDocument();
  });

  it("shows the server message for a deletion and never reports it deleted", async () => {
    await open(refusal(404, "Question not found."));
    fireEvent.click(screen.getByText("What is 2 + 2?"));
    fireEvent.click(await screen.findByText(/Delete/));
    fireEvent.click(await screen.findByTestId("delete-button"));

    await waitFor(() => shownError("Question not found."));
    expect(setError).not.toHaveBeenCalledWith({
      errorMessage: "Deleted successfully!",
      success: true
    });
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
  });
});
