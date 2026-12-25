import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearError } from "../../src/redux/errorSlice";
import KnowledgeQuestionSubmissionForm from "../../src/components/questionrequest/KnowledgeQuestionSubmissionForm.tsx";
import ClassicQuestionSubmissionForm from "../../src/components/questionrequest/ClassicQuestionSubmissionForm.tsx";
import { pictureFile, stubPictureApis } from "../pictureStubs";

const renderForm = (form) =>
  render(
    <Provider store={store}>
      <MemoryRouter>{form}</MemoryRouter>
    </Provider>
  );

const lastToast = () => store.getState().error.errorMessage;

beforeEach(() => {
  store.dispatch(clearError());
  store.dispatch(setUser({ username: "me", role: "user", gameBan: false }));
  global.fetch = vi.fn(() =>
    Promise.resolve({ ok: true, status: 201, json: () => Promise.resolve({}) })
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Knowledge submission form", () => {
  const fill = async (answer) => {
    stubPictureApis();
    renderForm(<KnowledgeQuestionSubmissionForm />);
    fireEvent.change(screen.getByLabelText("Choose a picture file"), {
      target: { files: [pictureFile()] }
    });
    await screen.findByRole("img", { name: "Preview of the chosen picture" });
    fireEvent.change(screen.getByLabelText("Answer:"), {
      target: { value: answer }
    });
  };

  it("refuses a difficulty that is not a whole number", async () => {
    await fill("Doge");
    fireEvent.change(screen.getByLabelText("Difficulty (1-5):"), {
      target: { value: "2.5" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit Question" }));

    expect(lastToast()).toBe("Difficulty must be a whole number.");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("lets the difficulty field be emptied instead of showing 0", () => {
    renderForm(<KnowledgeQuestionSubmissionForm />);
    const field = screen.getByLabelText("Difficulty (1-5):");

    fireEvent.change(field, { target: { value: "" } });

    expect(field).toHaveValue(null);
  });

  it("shows only its own message for an empty form, with no browser bubble first", () => {
    renderForm(<KnowledgeQuestionSubmissionForm />);

    fireEvent.click(screen.getByRole("button", { name: "Submit Question" }));

    expect(lastToast()).toBe("Choose a picture for the question.");
  });
});

describe("Classic submission form", () => {
  it("gives every option field its own name", () => {
    renderForm(<ClassicQuestionSubmissionForm />);

    for (const n of [1, 2, 3, 4]) {
      expect(screen.getByLabelText(`Option ${n}`)).toBeInTheDocument();
    }
  });

  it.each([
    ["a fraction", "2.5"],
    ["an empty box", ""]
  ])(
    "refuses %s as the difficulty and keeps what was typed",
    async (_, text) => {
      renderForm(<ClassicQuestionSubmissionForm />);
      fireEvent.change(screen.getByLabelText("Question:"), {
        target: { value: "Q?" }
      });
      for (const n of [1, 2, 3, 4]) {
        fireEvent.change(screen.getByLabelText(`Option ${n}`), {
          target: { value: `o${n}` }
        });
      }
      fireEvent.change(screen.getByLabelText("Correct Option (1-4):"), {
        target: { value: "2" }
      });
      fireEvent.change(screen.getByLabelText("Explanation:"), {
        target: { value: "Because." }
      });
      fireEvent.change(screen.getByLabelText("Difficulty (1-5):"), {
        target: { value: text }
      });

      fireEvent.click(screen.getByRole("button", { name: "Submit Question" }));
      // The form is emptied, if at all, once the submission has settled.
      await act(async () => {});

      expect(lastToast()).toBe("Difficulty must be a whole number.");
      expect(global.fetch).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Question:")).toHaveValue("Q?");
    }
  );

  it("lets the correct option field be emptied instead of showing 0", () => {
    renderForm(<ClassicQuestionSubmissionForm />);
    const field = screen.getByLabelText("Correct Option (1-4):");
    fireEvent.change(field, { target: { value: "3" } });

    fireEvent.change(field, { target: { value: "" } });

    expect(field).toHaveValue(null);
  });
});

describe("Question form feedback", () => {
  it("shows the validation message on the page too, as an alert", () => {
    renderForm(<ClassicQuestionSubmissionForm />);

    fireEvent.click(screen.getByRole("button", { name: "Submit Question" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Question is required."
    );
  });

  it("clears the validation message once the form is valid and sent", async () => {
    renderForm(<ClassicQuestionSubmissionForm />);
    fireEvent.click(screen.getByRole("button", { name: "Submit Question" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Question:"), {
      target: { value: "Q?" }
    });
    for (const n of [1, 2, 3, 4]) {
      fireEvent.change(screen.getByLabelText(`Option ${n}`), {
        target: { value: `o${n}` }
      });
    }
    fireEvent.change(screen.getByLabelText("Correct Option (1-4):"), {
      target: { value: "2" }
    });
    fireEvent.change(screen.getByLabelText("Explanation:"), {
      target: { value: "Because." }
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit Question" }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("keeps the submit button focusable while the question is sent", async () => {
    let finish;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({ ok: true, status: 201, json: () => Promise.resolve({}) });
        })
    );
    renderForm(<ClassicQuestionSubmissionForm />);
    fireEvent.change(screen.getByLabelText("Question:"), {
      target: { value: "Q?" }
    });
    for (const n of [1, 2, 3, 4]) {
      fireEvent.change(screen.getByLabelText(`Option ${n}`), {
        target: { value: `o${n}` }
      });
    }
    fireEvent.change(screen.getByLabelText("Correct Option (1-4):"), {
      target: { value: "2" }
    });
    fireEvent.change(screen.getByLabelText("Explanation:"), {
      target: { value: "Because." }
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit Question" }));
    const button = await screen.findByRole("button", { name: /Submitting/ });

    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    finish();
    await waitFor(() => expect(lastToast()).toBe("Question submitted!"));
  });
});
