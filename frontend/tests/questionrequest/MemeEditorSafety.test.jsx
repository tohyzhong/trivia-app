import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, fireEvent, act, waitFor } from "@testing-library/react";
import { failure, json } from "./adminDashboardHarness";
import {
  click,
  freshStaffSession,
  grumpy,
  listOf,
  openEditor,
  rickroll,
  sent,
  toast,
  type
} from "./memeEditorHarness";
import { stubPhone } from "../utils/phone";

const DISCARD = "Discard your unsaved changes?";
const name = () => screen.getByLabelText("Name");
const search = () => screen.getByLabelText("Search memes");
const dialog = () => screen.queryByRole("dialog");

/** The editor with Grumpy Cat open; `replies` answer what follows. */
const openGrumpy = async (...replies) => {
  await openEditor(listOf([grumpy, rickroll]), ...replies);
  await click(/Grumpy Cat/);
};

beforeEach(freshStaffSession);
afterEach(() => vi.unstubAllGlobals());

// Each way out of an open meme, and what is on the screen once it has been taken.
const WAYS_OUT = [
  {
    way: "another meme in the list",
    leave: () => click(/Rickroll/),
    left: () => expect(name()).toHaveValue("Rickroll")
  },
  {
    way: "New meme",
    leave: () => click("New meme"),
    left: () => expect(name()).toHaveValue("")
  },
  {
    way: "Back to dashboard",
    leave: async () => {
      fireEvent.click(screen.getByRole("link", { name: "Back to dashboard" }));
      await act(async () => {});
    },
    left: () => expect(screen.getByText("The dashboard")).toBeInTheDocument()
  },
  {
    way: "Back on a phone",
    phone: true,
    leave: () => click(/Back$/),
    left: () => expect(search()).toBeInTheDocument()
  }
];

describe.each(WAYS_OUT)("leaving by $way", ({ phone, leave, left }) => {
  beforeEach(() => {
    if (phone) stubPhone();
  });

  it("does not ask when nothing was changed", async () => {
    await openGrumpy();

    await leave();

    expect(dialog()).toBeNull();
    left();
  });

  it("asks when something was changed: cancel keeps it, discard leaves", async () => {
    await openGrumpy();
    await type("Name", "Half typed");

    await leave();
    expect(dialog()).toHaveAccessibleName(DISCARD);
    await click("Cancel");
    expect(dialog()).toBeNull();
    expect(name()).toHaveValue("Half typed");

    await leave();
    await click("Discard");
    left();
  });
});

describe("the question before something is lost", () => {
  it("is not asked for changes that were saved", async () => {
    const saved = { ...grumpy, name: "Tardar", __v: 1 };
    await openGrumpy(json({ meme: saved }), listOf([saved, rickroll]));
    await type("Name", "Tardar");
    await click("Save");

    await click(/Rickroll/);

    expect(dialog()).toBeNull();
  });

  it("is cancelled by Escape, keeping the text", async () => {
    await openGrumpy();
    await type("Name", "Half typed");
    await click(/Rickroll/);

    fireEvent(dialog(), new Event("cancel", { cancelable: true }));

    expect(dialog()).toBeNull();
    expect(name()).toHaveValue("Half typed");
  });

  it("before a delete names the stored meme, not the typed name", async () => {
    await openGrumpy();
    await type("Name", "Gigachad");

    await click("Delete meme");

    expect(dialog()).toHaveAccessibleName(
      "Delete Grumpy Cat? This cannot be undone."
    );
  });
});

describe("two staff on one meme", () => {
  const STALE =
    "This meme was changed by someone else. Reload it and try again.";
  const theirs = { ...grumpy, approved: false, __v: 1 };

  const saveStale = async () => {
    await openGrumpy(
      failure(STALE, 409),
      listOf([theirs, rickroll]),
      listOf([theirs, rickroll])
    );
    await type("Name", "Mine");
    await click("Save");
  };

  it("says a stale save was refused and loads the stored meme on request", async () => {
    await saveStale();
    expect(toast()).toMatchObject({ errorMessage: STALE, success: false });
    expect(dialog()).toHaveAccessibleName(
      "Someone else changed this meme, so your changes were not saved. Load the stored version and discard yours?"
    );

    await click("Reload");

    expect(name()).toHaveValue("Grumpy Cat");
    expect(screen.getByRole("switch")).not.toBeChecked();
  });

  it("keeps the typed text when the reload is cancelled", async () => {
    await saveStale();

    await click("Cancel");

    expect(name()).toHaveValue("Mine");
  });

  it("asks the same after a stale delete and loads the stored meme", async () => {
    await openGrumpy(
      failure(STALE, 409),
      listOf([theirs, rickroll]),
      listOf([theirs, rickroll])
    );

    await click("Delete meme");
    await click("Delete");

    expect(toast()).toMatchObject({ errorMessage: STALE, success: false });
    await click("Reload");
    expect(screen.getByRole("switch")).not.toBeChecked();
  });
});

describe("leaving the page", () => {
  const browserAsks = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("is questioned by the browser only while text is unsaved", async () => {
    const saved = { ...grumpy, name: "Tardar", __v: 1 };
    await openGrumpy(json({ meme: saved }), listOf([saved, rickroll]));
    expect(browserAsks()).toBe(false);

    await type("Name", "Tardar");
    expect(browserAsks()).toBe(true);

    await click("Save");
    expect(browserAsks()).toBe(false);

    await type("Name", "Half typed");
    await click(/Rickroll/);
    await click("Discard");
    expect(browserAsks()).toBe(false);
  });
});

describe("a write the server refuses", () => {
  it.each([
    ["save", "PUT", async () => click("Save")],
    [
      "delete",
      "DELETE",
      async () => {
        await click("Delete meme");
        await click("Delete");
      }
    ]
  ])("reads the list again after a failed %s", async (_what, method, act_) => {
    await openGrumpy(failure("Meme not found.", 404), listOf([rickroll]));

    await act_();

    expect(sent().map(([verb]) => verb)).toEqual(["GET", method, "GET"]);
    // The meme is gone, so its form is too.
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(search()).toHaveFocus();
    expect(toast()).toMatchObject({
      errorMessage: "Meme not found.",
      success: false
    });
    expect(screen.queryByRole("button", { name: /Grumpy Cat/ })).toBeNull();
  });
});

describe("the focus", () => {
  it("goes to the name of the meme that was opened", async () => {
    await openGrumpy();
    expect(name()).toHaveFocus();

    await click(/Rickroll/);
    expect(name()).toHaveFocus();
  });

  it("goes to the search field after a delete", async () => {
    await openGrumpy(json({}), listOf([rickroll]));
    await click("Delete meme");

    await click("Delete");

    expect(search()).toHaveFocus();
  });

  it("goes back to the row that was open after Back on a phone", async () => {
    stubPhone();
    await openGrumpy();

    await click(/Back$/);

    expect(screen.getByRole("button", { name: /Grumpy Cat/ })).toHaveFocus();
  });

  it("goes to the search field after Back from a new meme", async () => {
    stubPhone();
    await openEditor(listOf([grumpy]));
    await click("New meme");

    await click(/Back$/);

    expect(search()).toHaveFocus();
  });
});

describe("while something is on its way", () => {
  const never = () => new Promise(() => {});

  it("shows only the pressed button busy", async () => {
    await openGrumpy();
    global.fetch.mockImplementationOnce(never);

    await click("Save");

    expect(screen.getByRole("button", { name: /Save/ })).toHaveAttribute(
      "aria-busy",
      "true"
    );
    expect(screen.getByRole("button", { name: "Delete meme" })).toHaveAttribute(
      "aria-busy",
      "false"
    );
  });

  it("sends one search for a word typed letter by letter, the old rows held", async () => {
    await openEditor(listOf([grumpy]));
    global.fetch.mockImplementationOnce(never);

    for (const typed of ["r", "ri", "ric"]) await type("Search memes", typed);

    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Grumpy Cat/ })).toBeDisabled();
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1][1]).toBe("twentyq-memes?page=1&q=ric");
  });
});

describe("the pages of the list", () => {
  it("says which memes are shown and goes to the last page and back", async () => {
    await openEditor(
      listOf([grumpy], 1, 3, 101),
      listOf([rickroll], 3, 3, 101),
      listOf([grumpy], 1, 3, 101)
    );
    expect(screen.getByText("1 to 50 of 101")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "First page" })).toBeDisabled();

    await click("Last page");
    expect(screen.getByText("101 to 101 of 101")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Last page" })).toBeDisabled();

    await click("First page");
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
  });
});

describe("leaving while a write is on its way", () => {
  const sendSave = async () => {
    await openGrumpy();
    let answer;
    global.fetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve))
    );
    global.fetch.mockResolvedValueOnce(listOf([grumpy]));
    await type("Name", "Tardar");
    await click("Save");
    return () => act(async () => answer(json({ meme: { ...grumpy, __v: 1 } })));
  };

  it("is not offered by Back on a phone until the answer is in", async () => {
    stubPhone();
    const arrive = await sendSave();
    expect(screen.getByRole("button", { name: /Back$/ })).toBeDisabled();

    await arrive();
    await click(/Back$/);

    expect(dialog()).toBeNull();
    expect(search()).toBeInTheDocument();
  });

  it("is not offered by the link to the dashboard", async () => {
    await sendSave();
    const link = screen.getByRole("link", { name: "Back to dashboard" });
    expect(link).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(link);
    await act(async () => {});

    expect(dialog()).toBeNull();
    expect(screen.queryByText("The dashboard")).toBeNull();
  });
});
