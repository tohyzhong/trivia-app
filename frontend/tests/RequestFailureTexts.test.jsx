import "@testing-library/jest-dom";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor
} from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../src/redux/store";
import { clearError } from "../src/redux/errorSlice";
import ChatEntry from "../src/components/game/gamelobby/ChatEntry.tsx";
import ReportUser from "../src/components/game/gamelobby/ReportUser.tsx";
import { useSaveSettings } from "../src/components/game/gamelobby/useSaveSettings.ts";
import LogoutButton from "../src/components/navigationbar/LogoutButton.tsx";

vi.mock("../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const navigate = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async () => ({
  ...(await vi.importActual("react-router-dom")),
  useNavigate: () => navigate
}));

const SETTINGS = {
  numQuestions: 10,
  timePerQuestion: 30,
  difficulty: 3,
  categories: ["Memes"],
  name: "Lobby one",
  publicVisible: false
};

const withStore = ({ children }) => (
  <Provider store={store}>
    <MemoryRouter>{children}</MemoryRouter>
  </Provider>
);

const ACTIONS = {
  chat: (onSent = vi.fn()) => {
    render(<ChatEntry lobbyId="abc123" onSent={onSent} />, {
      wrapper: withStore
    });
    fireEvent.change(screen.getByPlaceholderText("Type your message here..."), {
      target: { value: "hello" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  },
  report: (setActive = vi.fn()) => {
    render(
      <ReportUser username="troll" lobbyId="abc123" setActive={setActive} />,
      { wrapper: withStore }
    );
    fireEvent.click(screen.getByLabelText("Spam"));
    fireEvent.click(screen.getByRole("button", { name: /report player/i }));
  },
  settings: () => {
    const { result } = renderHook(() => useSaveSettings("abc123", "classic"), {
      wrapper: withStore
    });
    result.current(SETTINGS, false);
  },
  logout: () => {
    render(<LogoutButton />, { wrapper: withStore });
    fireEvent.click(screen.getByText("Logout"));
  }
};

const shown = () => store.getState().error.errorMessage;

const reply = (ok, body) => ({
  ok,
  status: ok ? 200 : 429,
  json: async () => body
});

beforeEach(() => {
  store.dispatch(clearError());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a refused request shows the server's words", () => {
  it.each([
    ["chat", "Slow down."],
    ["report", "Failed to report user: Slow down."],
    ["settings", "Error saving settings: Slow down."],
    ["logout", "Logout failed: Slow down."]
  ])("%s", async (action, text) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(reply(false, { message: "Slow down." }))
    );

    ACTIONS[action]();

    await waitFor(() => expect(shown()).toBe(text));
    expect(store.getState().error.success).toBe(false);
  });
});

describe("a request with no answer says the server was not reached", () => {
  const UNREACHED =
    "Could not reach the server. Check your connection and try again.";

  it.each([
    ["chat", UNREACHED],
    ["report", `Error reporting user: ${UNREACHED}`],
    ["settings", `Error saving settings: ${UNREACHED}`],
    ["logout", `Error logging out: ${UNREACHED}`]
  ])("%s", async (action, text) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    );

    ACTIONS[action]();

    await waitFor(() => expect(shown()).toBe(text));
  });
});

describe("a failure that is not a refusal keeps the 'Error' wording", () => {
  const boom = () => {
    throw new Error("boom");
  };

  it.each([
    ["report", "Error reporting user: Error: boom", () => ACTIONS.report(boom)],
    [
      "logout",
      "Error logging out: Error: boom",
      () => {
        navigate.mockImplementationOnce(boom);
        ACTIONS.logout();
      }
    ]
  ])("%s", async (_, text, act) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(true, {})));

    act();

    await waitFor(() => expect(shown()).toBe(text));
  });
});

describe("the chat line", () => {
  const input = () => screen.getByPlaceholderText("Type your message here...");

  it("is cleared, and reported as sent, only once the server answers", async () => {
    let answer;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => (answer = resolve)))
    );
    const onSent = vi.fn();

    ACTIONS.chat(onSent);

    expect(onSent).not.toHaveBeenCalled();
    expect(input()).toHaveValue("hello");
    answer(reply(true, {}));
    await waitFor(() => expect(input()).toHaveValue(""));
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it("says the server took too long when the time limit passes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new DOMException("timed out", "TimeoutError"))
    );

    ACTIONS.chat();

    await waitFor(() =>
      expect(shown()).toBe("The server took too long to respond. Try again.")
    );
  });

  it("shows a general sentence for a refusal without a message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(false, {})));

    ACTIONS.chat();

    await waitFor(() => expect(shown()).toBe("Request failed"));
  });
});
