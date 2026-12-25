import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import KnowledgeQuestionSubmissionForm from "../../src/components/questionrequest/KnowledgeQuestionSubmissionForm.tsx";
import KnowledgeEditor from "../../src/components/questionrequest/admin/KnowledgeEditor";
import QuestionDetails from "../../src/components/questionrequest/admin/QuestionDetails";
import { jsonReply, pictureFile, stubPictureApis } from "../pictureStubs";

const SAVED = `/api/pictures/${"c".repeat(64)}.webp`;
const CONFIRM = "Confirm that you have the right to use this picture.";
const WEB_LINK = "Enter a web link that starts with http:// or https://.";
const TOO_LONG = "The source link must be at most 300 characters long.";
const OWN = "This is my own picture or I have the right to use it";
// "https://example.com/" is 20 characters.
const linkOf = (length) => `https://example.com/${"a".repeat(length - 20)}`;

beforeEach(() => {
  store.dispatch(setUser({ username: "me", role: "user", gameBan: false }));
  stubPictureApis();
  global.fetch = vi.fn((url) =>
    jsonReply(201, url.endsWith("/pictures/question") ? { picture: SAVED } : {})
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const choose = async () => {
  fireEvent.change(screen.getByLabelText("Choose a picture file"), {
    target: { files: [pictureFile("meme.png")] }
  });
  await screen.findByRole("img", { name: "Preview of the chosen picture" });
};
const tick = () => fireEvent.click(screen.getByLabelText(OWN));
const source = () => screen.getByLabelText("Source link");
const typeSource = (value) => fireEvent.change(source(), { target: { value } });
// The page keeps an empty alert of its own for the form's other problems.
const messages = () =>
  screen
    .queryAllByRole("alert")
    .map((alert) => alert.textContent)
    .filter(Boolean);

const BAD_LINKS = [
  ["no link", "", WEB_LINK],
  ["words", "my camera roll", WEB_LINK],
  ["a javascript: address", "javascript:alert(1)", WEB_LINK],
  ["a data: address", "data:text/html,<b>x</b>", WEB_LINK],
  ["an ftp: address", "ftp://x", WEB_LINK],
  ["an address with a user name", "https://user@host/", WEB_LINK],
  ["an address with a password", "https://user:pw@host/", WEB_LINK],
  ["301 characters", linkOf(301), TOO_LONG]
];

describe("the rights fields of the submission form", () => {
  const show = async () => {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <KnowledgeQuestionSubmissionForm />
        </MemoryRouter>
      </Provider>
    );
    await choose();
    fireEvent.change(screen.getByLabelText("Answer:"), {
      target: { value: "Doge" }
    });
  };
  const submit = () =>
    fireEvent.click(screen.getByRole("button", { name: /Submit/ }));

  it("name both problems under their fields and send nothing", async () => {
    await show();

    submit();

    expect(screen.getByText(CONFIRM, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(WEB_LINK, { exact: false })).toBeInTheDocument();
    expect(screen.getByLabelText(OWN)).toHaveAttribute("aria-invalid", "true");
    expect(source()).toHaveAttribute("aria-invalid", "true");
    expect(source()).toHaveAccessibleDescription(
      expect.stringContaining(WEB_LINK)
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each(BAD_LINKS)("refuse %s", async (_name, link, says) => {
    await show();
    tick();
    typeSource(link);

    submit();

    expect(messages()).toEqual([`⚠${says}`]);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("drop a problem once its field is changed", async () => {
    await show();
    submit();

    tick();
    typeSource("h");

    expect(messages()).toEqual([]);
    expect(source()).not.toHaveAttribute("aria-invalid", "true");
  });

  it("travel with the question, then empty", async () => {
    await show();
    tick();
    typeSource(`  ${linkOf(300)}  `);

    submit();

    await waitFor(() => expect(source()).toHaveValue(""));
    expect(screen.getByLabelText(OWN)).not.toBeChecked();
    const [, request] = global.fetch.mock.calls.at(-1);
    expect(JSON.parse(request.body).rights).toEqual({
      confirmed: true,
      source: linkOf(300)
    });
  });
});

describe("the source field", () => {
  it("names its limit before anything is sent", () => {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <KnowledgeQuestionSubmissionForm />
        </MemoryRouter>
      </Provider>
    );

    expect(source()).toHaveAccessibleDescription(
      expect.stringContaining("up to 300 characters")
    );
  });
});

describe("the rights fields of the editor", () => {
  const question = {
    _id: "7",
    question: SAVED,
    correctOption: "Earth",
    difficulty: 2,
    type: "knowledge"
  };
  const show = () => {
    const onSave = vi.fn();
    render(
      <KnowledgeEditor
        question={question}
        busy={false}
        onSave={onSave}
        onCancel={() => {}}
      />
    );
    return onSave;
  };
  const save = () => fireEvent.click(screen.getByText("Save"));

  it("appear only with a replacement picture", async () => {
    show();
    expect(screen.queryByLabelText(OWN)).toBeNull();

    await choose();

    expect(screen.getByLabelText(OWN)).toBeInTheDocument();
    expect(source()).toBeInTheDocument();
  });

  it("stop the save before anything is uploaded", async () => {
    const onSave = show();
    await choose();
    typeSource("ftp://example.com/meme.png");

    save();

    expect(messages()).toEqual([`⚠${CONFIRM}`, `⚠${WEB_LINK}`]);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("are saved with the replacement picture", async () => {
    const onSave = show();
    await choose();
    tick();
    typeSource("https://example.com/meme");

    save();

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledExactlyOnceWith(question, undefined, {
        confirmed: true,
        source: "https://example.com/meme"
      })
    );
  });
});

describe("the rights of a question in the detail panel", () => {
  // Late in the day: the date shown is the UTC one wherever the screen is.
  const AT = "2026-01-01T23:30:00.000Z";
  const show = (rights) =>
    render(
      <QuestionDetails
        panel={{
          selectedQuestion: {
            _id: "7",
            question: SAVED,
            correctOption: "Earth",
            difficulty: 2,
            type: "knowledge",
            rights
          },
          editModeQuestionId: null
        }}
        queue={{ busyIds: new Set(), categories: [] }}
        removals={{}}
        onSave={() => {}}
      />
    );
  const panel = () => document.querySelector(".question-details-request");

  it("show the source as a plain link, who confirmed and when", () => {
    show({ confirmedBy: "ann", source: "https://example.com/meme", at: AT });

    const link = screen.getByRole("link", { name: "https://example.com/meme" });
    expect(link).toHaveAttribute("href", "https://example.com/meme");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(panel()).toHaveTextContent(
      "Rights confirmed by: ann on Jan 1, 2026"
    );
  });

  it("show the source without a name once the account is gone", () => {
    show({ source: "https://example.com/meme", at: AT });

    expect(screen.getByRole("link")).toBeInTheDocument();
    expect(panel()).toHaveTextContent("Rights confirmed on: Jan 1, 2026");
    expect(panel()).not.toHaveTextContent("confirmed by");
  });

  it("make no link of a source that is not a web address", () => {
    show({ confirmedBy: "ann", source: "javascript:alert(1)", at: AT });

    expect(screen.queryByRole("link")).toBeNull();
    expect(panel()).toHaveTextContent("javascript:alert(1)");
  });

  it("say that none were recorded for a question stored without them", () => {
    show(undefined);

    expect(panel()).toHaveTextContent("Rights: not recorded");
    expect(panel()).not.toHaveTextContent("Source:");
  });
});
