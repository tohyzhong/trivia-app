import React from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Link } from "react-router-dom";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";
import QuestionRequestRoutes from "../../src/components/questionrequest/QuestionRequestRoutes";
import { stubPhone } from "../utils/phone";
import {
  answer,
  click,
  field,
  openCats,
  serverState,
  settle,
  show,
  signInAs,
  start,
  stop,
  toast,
  type,
  writes
} from "./PromptEditorHarness";

beforeEach(start);
afterEach(stop);

describe("the way to the prompts", () => {
  it("is a button in the admin dashboard's title row", async () => {
    await show(<AdminApprovalDashboard />);

    expect(screen.getByRole("link", { name: "Prompts" })).toHaveAttribute(
      "href",
      "/question-request/prompts"
    );
  });

  it("shows a player nothing and asks the server nothing", async () => {
    signInAs("user");

    await show();

    expect(
      screen.getByRole("heading", { name: "Access Denied" })
    ).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("the prompt editor", () => {
  it("lists the prompts and opens one with its answers", async () => {
    await openCats();

    expect(screen.getAllByText("3 answers")).toHaveLength(2);
    expect(field("Prompt")).toHaveValue("Name a meme with a cat");
    expect(screen.getByText("22 / 140")).toBeInTheDocument();
    expect(screen.getByText("3 / 40")).toBeInTheDocument();
    expect(field("Name of answer 1")).toHaveValue("Grumpy Cat");
    expect(field("Aliases of answer 1")).toHaveValue("grumpycat, grumpy kitty");
    expect(
      screen.getByRole("combobox", { name: "Tier of answer 3" })
    ).toHaveValue("rare");
  });

  it("asks for the searched text and for the next page", async () => {
    serverState.pages = 3;
    await show();

    await click("Next");
    type(field("Search prompts"), "cat & dog");
    await act(() => new Promise((done) => setTimeout(done, 300)));

    expect(global.fetch.mock.calls.map(([url]) => url.split("?")[1])).toEqual([
      "page=1&q=",
      "page=2&q=",
      "page=1&q=cat%20%26%20dog"
    ]);
    // The page's rows are on the screen, not only in the address that was asked for.
    expect(screen.getAllByText("3 answers")).toHaveLength(2);
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
  });

  it("turns back when the last page empties", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    serverState.pages = 2;
    await show();
    await click("Next");
    await click(/Name a meme with a cat/);
    serverState.pages = 1;

    await click("Delete prompt");

    expect(global.fetch.mock.calls.at(-1)[0]).toContain("?page=1&q=");
  });

  it("saves the changes, with the id of each answer it keeps", async () => {
    await openCats();
    type(field("Name of answer 2"), "Nyan");
    type(
      screen.getByRole("combobox", { name: "Tier of answer 2" }),
      "krillion"
    );
    type(field("Aliases of answer 2"), " rainbow cat , ,nyancat");
    fireEvent.click(screen.getByRole("switch", { name: /Approved/ }));
    await click("Add answer");
    await click("Remove answer 3");
    type(field("Name of answer 3"), "Maru");

    await click("Save");

    expect(writes()).toEqual([
      [
        "PUT",
        "/api/prompts/p1",
        {
          question: "Name a meme with a cat",
          approved: false,
          version: 0,
          answers: [
            answer("a1", "Grumpy Cat", "common", ["grumpycat", "grumpy kitty"]),
            answer("a2", "Nyan", "krillion", ["rainbow cat", "nyancat"]),
            { name: "Maru", aliases: [], tier: "common" }
          ]
        }
      ]
    ]);
    expect(toast()).toBe("Prompt saved.");
  });

  it("creates a prompt without an approval switch", async () => {
    await show();
    await click("New prompt");
    expect(screen.queryByRole("switch")).toBeNull();
    type(field("Prompt"), "Name a dance meme");
    ["Floss", "Griddy", "Dab"].forEach((name, i) =>
      type(field(`Name of answer ${i + 1}`), name)
    );

    await click("Save");

    const [method, path, body] = writes()[0];
    expect([method, path]).toEqual(["POST", "/api/prompts"]);
    expect(Object.keys(body)).toEqual(["question", "answers"]);
    expect(body.answers[0]).toEqual({
      name: "Floss",
      aliases: [],
      tier: "common"
    });
  });

  it("deletes a prompt only after a yes", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await openCats();

    await click("Delete prompt");
    expect(writes()).toEqual([]);

    confirm.mockReturnValue(true);
    await click("Delete prompt");
    expect(writes()).toEqual([["DELETE", "/api/prompts/p1", { version: 0 }]]);
    expect(screen.queryByRole("textbox", { name: "Prompt" })).toBeNull();
  });

  it("asks before unsaved text is left behind", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await openCats();
    type(field("Prompt"), "Name a cat meme");

    await click(/Name a meme with a dog/);

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(field("Prompt")).toHaveValue("Name a cat meme");
  });

  it("asks before the navbar leaves with unsaved text, and stays on no", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await show(
      <>
        <Link to="/question-request/admin-dashboard">Dashboard</Link>
        <QuestionRequestRoutes />
      </>
    );
    await click(/Name a meme with a cat/);
    type(field("Prompt"), "Name a cat meme");

    fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(field("Prompt")).toHaveValue("Name a cat meme");

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));
    await settle();

    // One ask per leave: the second click adds exactly one to the first click's one.
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("textbox", { name: "Prompt" })).toBeNull();
  });
});

describe("the prompt editor on a phone", () => {
  beforeEach(() => stubPhone());

  it("shows the list or one prompt, with one answer open at a time", async () => {
    await openCats();

    expect(screen.queryByRole("button", { name: "New prompt" })).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Edit prompt" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("textbox", { name: /Name of answer/ })).toEqual([
      field("Name of answer 1")
    ]);

    await click(/Nyan Cat/);
    expect(screen.getAllByRole("textbox", { name: /Name of answer/ })).toEqual([
      field("Name of answer 2")
    ]);

    await click("◂ Back");
    expect(
      screen.getByRole("button", { name: "New prompt" })
    ).toBeInTheDocument();
  });

  it("puts the focus on the opened answer and back on the list", async () => {
    await openCats();

    await click(/Nyan Cat/);
    expect(field("Name of answer 2")).toHaveFocus();

    await click("◂ Back");
    expect(screen.getByRole("heading", { name: "Prompts" })).toHaveFocus();
  });

  it("asks before a leave with unsaved text, and keeps the prompt on no", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await openCats();
    type(field("Prompt"), "Name a cat meme");

    await click("◂ Back");

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("heading", { name: "Edit prompt" })
    ).toBeInTheDocument();
  });
});
