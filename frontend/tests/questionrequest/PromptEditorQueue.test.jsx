import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerTo,
  click,
  field,
  MARKUP,
  openCats,
  reply,
  serverState,
  settle,
  show,
  start,
  stop,
  toast,
  type,
  writes
} from "./PromptEditorHarness";

beforeEach(start);
afterEach(stop);

const openQueue = async () => {
  await openCats();
  await click("Suggestions (2)");
};
const rowOf = (name) => within(screen.getByRole("listitem", { name }));
const chooseTier = (name, tier) =>
  type(rowOf(name).getByRole("combobox", { name: "Tier" }), tier);

describe("the suggestion queue", () => {
  it("shows what players typed as text, with how many typed it", async () => {
    await openQueue();

    expect(rowOf("Garfield").getByText("7")).toBeInTheDocument();
    expect(rowOf(MARKUP).getByRole("textbox")).toHaveValue(MARKUP);
    expect(document.querySelector("img")).toBeNull();
  });

  it("adds a suggestion under the edited name and chosen tier", async () => {
    await openCats();
    type(field("Prompt"), "Name a cat meme");
    await click("Suggestions (2)");
    const add = rowOf("Garfield").getByRole("button", { name: "Add" });
    expect(add).toBeDisabled();
    type(rowOf("Garfield").getByRole("textbox"), "Garfield the Cat");
    chooseTier("Garfield", "rare");

    await click("Add", rowOf("Garfield"));

    expect(writes()).toEqual([
      [
        "POST",
        "/api/prompts/p1/suggestions/resolve",
        {
          action: "add",
          norm: "garfield",
          name: "Garfield the Cat",
          tier: "rare"
        }
      ]
    ]);
    expect(screen.queryByRole("listitem", { name: "Garfield" })).toBeNull();
    await click("Editor");
    expect(field("Name of answer 4")).toHaveValue("Garfield the Cat");
    expect(field("Prompt")).toHaveValue("Name a cat meme");
    // The add moved the prompt's stamp: the next save names it, or the server refuses.
    type(field("Name of answer 1"), "Grumpier Cat");
    await click("Save");
    expect(writes().at(-1)[2].version).toBe(1);
  });

  it("dismisses a suggestion", async () => {
    await openQueue();

    await click("Dismiss", rowOf("Garfield"));

    expect(writes()[0][2]).toEqual({ action: "dismiss", norm: "garfield" });
    expect(screen.queryByRole("listitem", { name: "Garfield" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Suggestions (1)" })
    ).toBeTruthy();
  });

  it("keeps a typed suggestion while the tabs are switched", async () => {
    await openQueue();
    type(rowOf("Garfield").getByRole("textbox"), "Garfield the Cat");
    chooseTier("Garfield", "rare");

    await click("Editor");
    await click("Suggestions (2)");

    expect(rowOf("Garfield").getByRole("textbox")).toHaveValue(
      "Garfield the Cat"
    );
    expect(
      rowOf("Garfield").getByRole("combobox", { name: "Tier" })
    ).toHaveValue("rare");
  });

  it("says why a suggestion was not added and keeps it", async () => {
    serverState.refusal = "The prompt already has 40 answers.";
    await openQueue();
    chooseTier("Garfield", "rare");

    await click("Add", rowOf("Garfield"));

    expect(toast()).toBe("The prompt already has 40 answers.");
    expect(rowOf("Garfield").getByRole("textbox")).toHaveValue("Garfield");
  });

  it("says when the queue is empty", async () => {
    serverState.suggestions = [];
    await openCats();
    await click(/^Suggestions/);

    expect(screen.getByText("No suggestions.")).toBeInTheDocument();
  });

  it("asks the queue again when a load failed", async () => {
    await show();
    const calls = { count: 0 };
    global.fetch = vi.fn(async (url, init) => {
      const path = url.slice(url.indexOf("/api/"));
      if (init.method === "GET" && path.includes("/suggestions")) {
        calls.count += 1;
        if (calls.count === 1) return reply({}, 500);
      }
      return answerTo(init.method, path, init.body && JSON.parse(init.body));
    });
    await click(/Name a meme with a cat/);
    await click(/^Suggestions/);
    expect(screen.getByRole("alert")).toBeInTheDocument();

    await click("Retry");

    expect(screen.getByRole("listitem", { name: "Garfield" })).toBeTruthy();
  });

  it("holds a suggestion back while a save is running", async () => {
    let releaseSave;
    const saving = new Promise((done) => {
      releaseSave = done;
    });
    await openCats();
    global.fetch = vi.fn((url, init) =>
      init.method === "PUT"
        ? saving.then(() => reply({ message: "Prompt saved.", prompt: cats }))
        : answerTo(
            init.method,
            url.slice(url.indexOf("/api/")),
            init.body && JSON.parse(init.body)
          )
    );
    await click("Save");
    await click("Suggestions (2)");

    const add = rowOf("Garfield").getByRole("button", { name: "Add" });
    expect(add).toHaveAttribute("aria-disabled", "true");
    chooseTier("Garfield", "rare");
    await click("Add", rowOf("Garfield"));
    expect(writes().filter(([method]) => method === "POST")).toEqual([]);

    await act(() => releaseSave());
    await settle();
    await click("Add", rowOf("Garfield"));
    expect(writes().filter(([method]) => method === "POST")).toHaveLength(1);
  });
});
