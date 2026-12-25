import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerTo,
  cats,
  click,
  field,
  openCats,
  reply,
  serverState,
  settle,
  start,
  stop,
  toast,
  type,
  writes
} from "./PromptEditorHarness";

beforeEach(start);
afterEach(stop);

describe("what the editor does with a draft", () => {
  it("says why the server refused and keeps what was typed", async () => {
    serverState.refusal = "Two answers cannot share a name or alias.";
    await openCats();
    type(field("Name of answer 2"), "Grumpy Cat");

    await click("Save");

    expect(toast()).toBe("Two answers cannot share a name or alias.");
    expect(field("Name of answer 2")).toHaveValue("Grumpy Cat");
  });

  it("holds the form still while a save runs, so no typing is lost", async () => {
    let releaseSave;
    const saving = new Promise((done) => {
      releaseSave = done;
    });
    await openCats();
    global.fetch = vi.fn((url, init) =>
      init.method === "PUT"
        ? saving.then(() =>
            reply({ message: "Prompt saved.", prompt: { ...cats, version: 1 } })
          )
        : answerTo(
            init.method,
            url.slice(url.indexOf("/api/")),
            init.body && JSON.parse(init.body)
          )
    );

    await click("Save");
    // Nothing between the click and the reply can be edited: whatever was typed would be
    // discarded when the stored prompt takes the form's place.
    expect(field("Name of answer 1")).toBeDisabled();

    await act(() => releaseSave());
    await settle();
    expect(toast()).toBe("Prompt saved.");
    expect(field("Name of answer 1")).toHaveValue("Grumpy Cat");
  });

  it.each([
    ["an answer with no name", () => type(field("Name of answer 2"), "   ")],
    [
      "two answers under one name",
      () => type(field("Name of answer 2"), "grumpy cat!")
    ],
    [
      "a 6th alias",
      () => type(field("Aliases of answer 1"), "a, b, c, d, e, f")
    ]
  ])("blocks a save of $a before it is sent", async (_, prepare) => {
    await openCats();

    prepare();
    await click("Save");

    expect(writes()).toEqual([]);
    expect(toast()).toBeTruthy();
  });

  it("offers no remove while a prompt has only its three answers", async () => {
    await openCats();

    expect(
      screen.getByRole("button", { name: "Remove answer 1" })
    ).toBeDisabled();

    await click("Add answer");
    expect(
      screen.getByRole("button", { name: "Remove answer 1" })
    ).toBeEnabled();
  });

  it("puts the focus on the next answer when one is removed", async () => {
    await openCats();
    await click("Add answer");

    await click("Remove answer 3");

    expect(field("Name of answer 3")).toHaveFocus();
  });

  it("puts the focus on the answer Add answer creates", async () => {
    await openCats();

    await click("Add answer");

    expect(field("Name of answer 4")).toHaveFocus();
  });

  it("puts the focus back on the list when a prompt is deleted", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await openCats();

    await click("Delete prompt");

    expect(screen.getByRole("heading", { name: "Prompts" })).toHaveFocus();
  });

  it("names the approval switch without the look's On and Off", async () => {
    await openCats();

    expect(
      screen.getByRole("switch", { name: "Approved (can be drawn)" })
    ).toBeInTheDocument();
  });

  it("marks the switch as the keyboard reads it", async () => {
    await openCats();
    const box = screen.getByRole("switch", { name: "Approved (can be drawn)" });
    expect(box).toBeChecked();

    fireEvent.click(box);

    expect(box).not.toBeChecked();
  });
});
