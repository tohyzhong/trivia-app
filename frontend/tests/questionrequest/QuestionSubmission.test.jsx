import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, waitFor, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearError } from "../../src/redux/errorSlice";
import ClassicQuestionSubmissionForm from "../../src/components/questionrequest/ClassicQuestionSubmissionForm.tsx";
import KnowledgeQuestionSubmissionForm from "../../src/components/questionrequest/KnowledgeQuestionSubmissionForm";

const reply = (status, body = {}) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

const renderForm = (ui) =>
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>
  );

const toast = () => store.getState().error;
const submitButton = () => screen.getByRole("button", { name: /Submit/ });

// What the server was sent: path, method and the parsed body of the one request.
const sent = () => {
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const [url, init] = global.fetch.mock.calls[0];
  return {
    // The host part comes from the build's API address; the test checks the route.
    path: url.slice(url.indexOf("/api/")),
    method: init.method,
    body: JSON.parse(init.body)
  };
};

// jsdom never loads images: the preview loads.
const stubImageLoads = () =>
  vi.stubGlobal(
    "Image",
    class {
      set src(_url) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
  );

beforeEach(() => {
  store.dispatch(clearError());
  store.dispatch(setUser({ username: "testUser", role: "user" }));
  global.fetch = vi.fn(() => reply(201, {}));
});
afterEach(() => vi.unstubAllGlobals());

const fillClassic = ({ correct = "4", difficulty = "1" } = {}) => {
  fireEvent.change(screen.getByLabelText("Question:"), {
    target: { value: "What is 2 + 2?" }
  });
  for (const n of [1, 2, 3, 4]) {
    fireEvent.change(screen.getByLabelText(`Option ${n}`), {
      target: { value: `Option ${n}` }
    });
  }
  fireEvent.change(screen.getByLabelText("Correct Option (1-4):"), {
    target: { value: correct }
  });
  fireEvent.change(screen.getByLabelText("Explanation:"), {
    target: { value: "Because 2 + 2 = 4." }
  });
  fireEvent.change(screen.getByLabelText("Difficulty (1-5):"), {
    target: { value: difficulty }
  });
};

describe("ClassicQuestionSubmissionForm", () => {
  it("asks for the question first when the form is empty", () => {
    renderForm(<ClassicQuestionSubmissionForm />);

    fireEvent.click(submitButton());

    expect(toast()).toMatchObject({
      errorMessage: "Question is required.",
      success: false
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("asks for every option once the question is filled", () => {
    renderForm(<ClassicQuestionSubmissionForm />);
    fireEvent.change(screen.getByLabelText("Question:"), {
      target: { value: "Q?" }
    });

    fireEvent.click(submitButton());

    expect(toast().errorMessage).toBe("All options must be filled.");
  });

  it("refuses a correct option outside 1 to 4", () => {
    renderForm(<ClassicQuestionSubmissionForm />);
    fillClassic({ correct: "5" });

    fireEvent.click(submitButton());

    expect(toast().errorMessage).toBe(
      "Correct option must be an integer between 1 and 4."
    );
  });

  it("asks for the explanation", () => {
    renderForm(<ClassicQuestionSubmissionForm />);
    fillClassic();
    fireEvent.change(screen.getByLabelText("Explanation:"), {
      target: { value: "  " }
    });

    fireEvent.click(submitButton());

    expect(toast().errorMessage).toBe("Explanation is required.");
  });

  it("sends the question to the server, thanks the player and empties the form", async () => {
    renderForm(<ClassicQuestionSubmissionForm />);
    fillClassic();

    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(toast()).toMatchObject({
        errorMessage: "Question submitted!",
        success: true
      })
    );
    expect(sent()).toEqual({
      path: "/api/questions/request",
      method: "POST",
      body: {
        question: "What is 2 + 2?",
        options: ["Option 1", "Option 2", "Option 3", "Option 4"],
        correctOption: 4,
        explanation: "Because 2 + 2 = 4.",
        category: "Community",
        difficulty: 1,
        createdBy: "testUser"
      }
    });
    expect(screen.getByLabelText("Question:")).toHaveValue("");
  });

  it("shows the server's reason and keeps what was typed when the question is refused", async () => {
    global.fetch = vi.fn(() => reply(400, { message: "Question too long." }));
    renderForm(<ClassicQuestionSubmissionForm />);
    fillClassic();

    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(toast().errorMessage).toBe("Question too long.")
    );
    expect(screen.getByLabelText("Question:")).toHaveValue("What is 2 + 2?");
  });

  it("gives a general message for a server error", async () => {
    global.fetch = vi.fn(() => reply(500, { message: "stack trace" }));
    renderForm(<ClassicQuestionSubmissionForm />);
    fillClassic();

    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(toast().errorMessage).toBe(
        "An error occurred while submitting your question. Please try again later."
      )
    );
  });
});

describe("KnowledgeQuestionSubmissionForm", () => {
  const fill = async ({ image = "test.jpg", answer = "42" } = {}) => {
    stubImageLoads();
    fireEvent.change(screen.getByLabelText("Question: (Image URL)"), {
      target: { value: image }
    });
    fireEvent.change(screen.getByLabelText("Answer:"), {
      target: { value: answer }
    });
    await screen.findByAltText("Preview");
  };

  it("asks for the question when the form is empty", () => {
    renderForm(<KnowledgeQuestionSubmissionForm />);

    fireEvent.click(submitButton());

    expect(toast().errorMessage).toBe("Question is required.");
  });

  it("asks for a valid image address when the picture does not load", async () => {
    vi.stubGlobal(
      "Image",
      class {
        set src(_url) {
          setTimeout(() => this.onerror?.(), 0);
        }
      }
    );
    renderForm(<KnowledgeQuestionSubmissionForm />);
    fireEvent.change(screen.getByLabelText("Question: (Image URL)"), {
      target: { value: "invalid-url" }
    });
    fireEvent.change(screen.getByLabelText("Answer:"), {
      target: { value: "Some answer" }
    });
    await screen.findByText(/Could not load image from provided URL/);

    fireEvent.click(submitButton());

    expect(toast().errorMessage).toBe("Please provide a valid image URL");
  });

  it("asks for the answer", async () => {
    renderForm(<KnowledgeQuestionSubmissionForm />);
    await fill({ answer: "  " });

    fireEvent.click(submitButton());

    expect(toast().errorMessage).toBe("Answer is required");
  });

  it("refuses a difficulty outside 1 to 5", async () => {
    renderForm(<KnowledgeQuestionSubmissionForm />);
    await fill();
    fireEvent.change(screen.getByLabelText("Difficulty (1-5):"), {
      target: { value: "9" }
    });

    fireEvent.click(submitButton());

    expect(toast().errorMessage).toBe("Difficulty must be between 1 and 5.");
  });

  it("sends the question to the server and thanks the player", async () => {
    renderForm(<KnowledgeQuestionSubmissionForm />);
    await fill();
    fireEvent.change(screen.getByLabelText("Difficulty (1-5):"), {
      target: { value: "2" }
    });

    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(toast()).toMatchObject({
        errorMessage: "Question submitted!",
        success: true
      })
    );
    expect(sent()).toEqual({
      path: "/api/questions/requestknowledge",
      method: "POST",
      body: {
        question: "test.jpg",
        answer: "42",
        difficulty: 2,
        createdBy: "testUser"
      }
    });
  });
});

describe("Submission forms for a game-banned player", () => {
  it.each([
    ["classic", <ClassicQuestionSubmissionForm key="c" />],
    ["knowledge", <KnowledgeQuestionSubmissionForm key="k" />]
  ])("show the ban notice instead of the %s form", (_, form) => {
    store.dispatch(setUser({ username: "testUser", gameBan: true }));
    renderForm(form);

    expect(screen.queryByRole("button", { name: /Submit/ })).toBeNull();
  });
});
