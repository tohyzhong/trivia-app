import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import { clearLobby } from "../../src/redux/lobbySlice.tsx";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const SQUADS = { A: ["amy", "cat"], B: ["bob", "dan"] };
const player = (score, rest) => ({ score, answerHistory: {}, ...rest });
const STATES = {
  amy: player(20),
  bob: player(10),
  cat: player(30),
  dan: player(10)
};
const ALL_LINES = [{ sender: "bob", message: "to everyone" }];
const TEAM_LINES = [{ sender: "cat", message: "to my team" }];

const chat = (props) => (
  <Provider store={store}>
    <GameChat
      lobbyId="abc123"
      chatMessages={ALL_LINES}
      gameType="versus-classic"
      {...props}
    />
  </Provider>
);
const renderChat = (props) => render(chat(props));

const team = (name) =>
  within(screen.getByRole("group", { name: new RegExp(`^${name}`) }));
const players = (name) =>
  team(name)
    .getAllByText(/./)
    .filter((el) => el.className.includes("cosmetic-plain-name"))
    .map((el) => el.textContent);
const tab = (name) =>
  screen.getByRole("button", { name: new RegExp(`^${name}`) });
const type = (text) => fireEvent.change(input(), { target: { value: text } });
const input = () => screen.getByRole("textbox");
const send = async (text) => {
  fireEvent.change(input(), { target: { value: text } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  });
};
const sent = () => JSON.parse(fetch.mock.calls.at(-1)[1].body);

beforeEach(() => {
  store.dispatch(clearLobby());
  store.dispatch(setUser({ username: "amy", role: "user" }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("Score summary of a teams match", () => {
  it("groups the players by team, each with its average", () => {
    renderChat({ playerStates: STATES, squads: SQUADS });

    expect(players("Team A")).toEqual(["cat", "amy"]);
    expect(players("Team B")).toEqual(["bob", "dan"]);
    expect(team("Team A").getByText("Average 25")).toBeInTheDocument();
    expect(team("Team B").getByText("Average 10")).toBeInTheDocument();
  });

  it("counts a member who left and shows one decimal", () => {
    renderChat({
      playerStates: {
        amy: player(600),
        bob: player(400),
        cat: player(300),
        dan: player(400),
        eve: player(100, { absent: true })
      },
      squads: { A: ["amy", "cat", "eve"], B: ["bob", "dan"] }
    });

    expect(team("Team A").getByText("Average 333.33")).toBeInTheDocument();
  });
});

describe("Team chat", () => {
  const inMatch = { squads: SQUADS, teamMessages: TEAM_LINES };

  it.each([
    ["a match without teams", {}],
    [
      "somebody on neither team",
      { squads: { A: ["x"], B: ["y"] }, teamMessages: [] }
    ],
    ["a finished match", { squads: SQUADS }]
  ])("has no tabs for %s", (_case, props) => {
    renderChat(props);

    expect(
      screen.queryByRole("button", { name: /^(All|Team)/ })
    ).not.toBeInTheDocument();
    expect(screen.getByText("to everyone")).toBeInTheDocument();
  });

  it("keeps the two chats apart and counts the unread team lines", () => {
    renderChat(inMatch);

    expect(tab("All")).toHaveAttribute("aria-pressed", "true");
    expect(tab("Team")).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("to my team")).not.toBeInTheDocument();

    fireEvent.click(tab("Team"));

    expect(tab("Team")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("to my team")).toBeInTheDocument();
    expect(screen.queryByText("to everyone")).not.toBeInTheDocument();
  });

  it("badges a team line that arrives while All is shown", () => {
    const view = renderChat({ squads: SQUADS, teamMessages: [] });
    expect(tab("Team")).toHaveTextContent(/^Team$/);

    view.rerender(chat(inMatch));

    expect(tab("Team")).toHaveAccessibleName("Team, 1 unread");
    fireEvent.click(tab("Team"));
    expect(tab("Team")).toHaveTextContent(/^Team$/);
  });

  it("sends to the team from the Team tab only, and says so", async () => {
    renderChat(inMatch);

    await send("for all");
    expect(sent()).toEqual({ player: "amy", message: "for all" });

    fireEvent.click(tab("Team"));
    expect(input()).toHaveAttribute("placeholder", "Message your team only...");
    await send("for us");
    expect(sent()).toEqual({ player: "amy", message: "for us", team: true });
  });

  it("keeps each chat's own unsent line when the tab changes", () => {
    renderChat(inMatch);
    type("half for all");

    fireEvent.click(tab("Team"));
    expect(input()).toHaveValue("");
    type("the answer is B");

    fireEvent.click(tab("All"));
    expect(input()).toHaveValue("half for all");
    fireEvent.click(tab("Team"));
    expect(input()).toHaveValue("the answer is B");
  });

  it("keeps the unsent lines when the match ends and its screen is left", () => {
    const running = renderChat(inMatch);
    type("half for all");
    fireEvent.click(tab("Team"));
    type("the answer is B");
    running.unmount();

    const finished = renderChat({ squads: SQUADS });
    expect(input()).toHaveValue("half for all");
    finished.unmount();

    renderChat(inMatch);
    fireEvent.click(tab("Team"));
    expect(input()).toHaveValue("the answer is B");
  });

  it("starts another lobby with empty lines", () => {
    const first = renderChat(inMatch);
    type("half for all");
    first.unmount();

    renderChat({ lobbyId: "other" });

    expect(input()).toHaveValue("");
  });
});
