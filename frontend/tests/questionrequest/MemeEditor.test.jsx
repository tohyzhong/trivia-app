import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, fireEvent, act, waitFor } from "@testing-library/react";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import {
  failure,
  json,
  queueOf,
  renderWithProviders
} from "./adminDashboardHarness";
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

beforeEach(freshStaffSession);

describe("the list of memes", () => {
  it("shows each meme with how many aliases it has", async () => {
    await openEditor(listOf([grumpy, rickroll]));

    expect(
      screen.getByRole("button", { name: /Grumpy Cat.*2 aliases/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Rickroll.*1 alias$/ })
    ).toBeInTheDocument();
    expect(sent()).toEqual([["GET", "twentyq-memes?page=1&q=", undefined]]);
  });

  it("says that there are none", async () => {
    await openEditor(listOf([], 1, 0));

    expect(screen.getByText("No memes found.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
  });

  it("offers to load again after a failure", async () => {
    await openEditor(failure("No database."), listOf([grumpy]));
    expect(screen.getByRole("alert")).toHaveTextContent("No database.");

    await click("Retry");

    expect(
      screen.getByRole("button", { name: /Grumpy Cat/ })
    ).toBeInTheDocument();
  });

  it("asks for the searched text, from the first page", async () => {
    await openEditor(
      listOf([grumpy], 1, 2),
      listOf([rickroll], 2, 2),
      listOf([grumpy])
    );
    await click("Next page");

    await type("Search memes", "a&b");

    await waitFor(() => expect(sent()).toHaveLength(3));
    expect(sent().map(([, path]) => path)).toEqual([
      "twentyq-memes?page=1&q=",
      "twentyq-memes?page=2&q=",
      "twentyq-memes?page=1&q=a%26b"
    ]);
  });

  it("turns the pages", async () => {
    await openEditor(
      listOf([grumpy], 1, 2),
      listOf([rickroll], 2, 2),
      listOf([grumpy], 1, 2)
    );
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous page" })
    ).toBeDisabled();

    await click("Next page");
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

    await click("Previous page");
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
  });
});

describe("changing a meme", () => {
  const open = async (...replies) => {
    await openEditor(listOf([grumpy, rickroll]), ...replies);
    await click(/Grumpy Cat/);
  };

  it("fills the form with it and counts the description", async () => {
    await open();

    expect(screen.getByLabelText("Name")).toHaveValue("Grumpy Cat");
    expect(screen.getByLabelText("Aliases (up to 10)")).toHaveValue(
      "grumpy kitty, tardar sauce"
    );
    expect(screen.getByLabelText(/^Description/)).toHaveValue(
      grumpy.description
    );
    expect(screen.getByText("57 / 1,500 (50 to 1,500)")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Approved/ })).toBeChecked();
    expect(screen.getByRole("button", { name: /Grumpy Cat/ })).toHaveAttribute(
      "aria-current",
      "true"
    );
  });

  it("saves what was typed and reads the list again", async () => {
    const saved = { ...grumpy, name: "Tardar Sauce", approved: false };
    await open(json({ meme: saved }), listOf([saved]));
    await type("Name", "Tardar Sauce");
    await type("Aliases (up to 10)", " grumpycat ,, grumpy kitty, ");
    fireEvent.click(screen.getByRole("switch", { name: /Approved/ }));

    await click("Save");

    expect(sent().slice(1)).toEqual([
      [
        "PUT",
        "twentyq-memes/1",
        {
          name: "Tardar Sauce",
          aliases: ["grumpycat", "grumpy kitty"],
          description: grumpy.description,
          approved: false,
          __v: 0
        }
      ],
      ["GET", "twentyq-memes?page=1&q=", undefined]
    ]);
    expect(toast()).toMatchObject({
      errorMessage: "Meme saved.",
      success: true
    });
    expect(
      screen.getByRole("button", { name: /Tardar Sauce/ })
    ).toBeInTheDocument();
  });

  it("keeps the typed text and says why a save was refused", async () => {
    await open(failure("A meme with this name already exists.", 400));
    await type("Name", "Rickroll");

    await click("Save");

    expect(toast()).toMatchObject({
      errorMessage: "A meme with this name already exists.",
      success: false
    });
    expect(screen.getByLabelText("Name")).toHaveValue("Rickroll");
  });
});

describe("adding and deleting", () => {
  const fresh = { ...grumpy, _id: "3", name: "Gigachad", aliases: [] };

  it("adds a meme without an approval, then saves it as the same one", async () => {
    await openEditor(
      listOf([]),
      json({ meme: fresh }),
      listOf([fresh]),
      json({ meme: fresh }),
      listOf([fresh])
    );
    await click("New meme");
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete meme" })).toBeNull();
    await type("Name", "Gigachad");
    await type(/^Description/, fresh.description);

    screen.getByRole("button", { name: "Save" }).focus();
    await click("Save");
    // The focus stays, so the next save can come from the keyboard too.
    expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
    await click("Save");

    const body = {
      name: "Gigachad",
      aliases: [],
      description: fresh.description
    };
    expect(sent().filter(([method]) => method !== "GET")).toEqual([
      ["POST", "twentyq-memes", body],
      ["PUT", "twentyq-memes/3", { ...body, approved: true, __v: 0 }]
    ]);
  });

  it("deletes only once the question is answered", async () => {
    await openEditor(listOf([grumpy]), json({}), listOf([]));
    await click(/Grumpy Cat/);
    await click("Delete meme");
    await click("Cancel");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent()).toHaveLength(1);

    await click("Delete meme");
    await click("Delete");

    expect(sent()[1]).toEqual(["DELETE", "twentyq-memes/1", { __v: 0 }]);
    expect(toast()).toMatchObject({
      errorMessage: "Meme deleted.",
      success: true
    });
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByText("No memes found.")).toBeInTheDocument();
  });

  it("goes back a page when the last meme of one is deleted", async () => {
    await openEditor(
      listOf([grumpy], 1, 2),
      listOf([rickroll], 2, 2),
      json({}),
      listOf([], 2, 1),
      listOf([grumpy])
    );
    await click("Next page");
    await click(/Rickroll/);
    await click("Delete meme");

    await click("Delete");

    expect(sent().at(-1)).toEqual([
      "GET",
      "twentyq-memes?page=1&q=",
      undefined
    ]);
    expect(
      screen.getByRole("button", { name: /Grumpy Cat/ })
    ).toBeInTheDocument();
  });
});

describe("on a phone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the list alone, then the open meme alone with a way back", async () => {
    stubPhone();
    await openEditor(listOf([grumpy]));
    expect(screen.queryByText(/Choose a meme/)).toBeNull();

    await click(/Grumpy Cat/);
    expect(screen.queryByLabelText("Search memes")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Edit meme" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Save" })).toHaveLength(1);

    await click(/Back$/);
    expect(screen.getByLabelText("Search memes")).toBeInTheDocument();
  });
});

describe("who sees it", () => {
  it("shows a player nothing and asks the server nothing", async () => {
    store.dispatch(setUser({ username: "player", role: "user" }));

    await openEditor();

    expect(screen.getByText("Access Denied")).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("is reached from the admin dashboard", async () => {
    global.fetch.mockResolvedValue(queueOf([]));

    renderWithProviders();
    await act(async () => {});

    expect(screen.getByRole("link", { name: "Memes" })).toHaveAttribute(
      "href",
      "/question-request/memes"
    );
  });
});
