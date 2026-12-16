import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { setError } from "../../src/redux/errorSlice";
import {
  failure,
  openQueue,
  signInAdmin,
  waitingClassic as pending
} from "./adminDashboardHarness";

vi.mock("../../src/redux/errorSlice", async () => {
  const actual = await vi.importActual("../../src/redux/errorSlice");
  return {
    ...actual,
    setError: vi.fn((payload) => ({ type: "error/setError", payload }))
  };
});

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
  beforeEach(signInAdmin);

  it("shows the server message for an approval and keeps the question listed", async () => {
    await openQueue(
      [pending],
      failure("This question was already moderated.", 409)
    );
    fireEvent.change(document.querySelector(".category-select"), {
      target: { value: "General" }
    });

    fireEvent.click(screen.getByText("Approve"));

    await waitFor(() => shownError("This question was already moderated."));
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
  });

  it("shows the server message for a rejection and keeps the question listed", async () => {
    await openQueue(
      [pending],
      failure("This question was already moderated.", 409)
    );
    fireEvent.click(screen.getByText("Reject"));
    fireEvent.click(await screen.findByTestId("reject-button"));

    await waitFor(() => shownError("This question was already moderated."));
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
  });

  it("shows the server message for an edit and never reports it saved", async () => {
    await openQueue(
      [pending],
      failure("The correct option must be a whole number from 1 to 4.", 400)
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
    await openQueue([pending], failure("Question not found.", 404));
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
