import "@testing-library/jest-dom";
import React from "react";
import { describe, it, vi, beforeEach, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import CurrencyBar from "../src/components/game/subcomponents/CurrencyBar.tsx";
import ClassicQuestionSubmissionForm from "../src/components/questionrequest/ClassicQuestionSubmissionForm.tsx";
import KnowledgeQuestionSubmissionForm from "../src/components/questionrequest/KnowledgeQuestionSubmissionForm.tsx";
import FriendsList from "../src/components/profilepage/FriendsList.tsx";
import Profile from "../src/components/profilepage/Profile.tsx";
import store from "../src/redux/store";
import { setLobby } from "../src/redux/lobbySlice";
import { setUser } from "../src/redux/userSlice";

ModuleRegistry.registerModules([AllCommunityModule]);

const BAN_NOTICE = /banned from the game/i;

const signIn = (gameBan) =>
  store.dispatch(
    setUser({
      username: "testuser",
      email: "test@test.com",
      verified: true,
      chatBan: false,
      gameBan,
      role: "user"
    })
  );

const renderAt = (path, routePath, element) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePath} element={element} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const reply = (body) => ({ ok: true, json: () => Promise.resolve(body) });

beforeEach(() => {
  vi.resetAllMocks();
  global.fetch = vi.fn();
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
  };
  store.dispatch(
    setLobby({
      lobbyId: "abc123",
      status: "in-progress",
      currency: 100,
      powerups: { hintBoosts: 1, addTimes: 2, doublePoints: 3 }
    })
  );
});

describe("shop", () => {
  const openShop = () => {
    renderAt("/play/abc123", "/play/:id", <CurrencyBar />);
    fireEvent.click(screen.getByRole("button", { name: "Shop" }));
  };

  it("offers top-ups and power-ups to an account that is not banned", async () => {
    signIn(false);
    openShop();
    fireEvent.click(screen.getByRole("tab", { name: "Coins" }));

    expect(await screen.findByText("Top Up")).toBeInTheDocument();
    expect(screen.queryByText(BAN_NOTICE)).not.toBeInTheDocument();
  });

  it("shows the ban message instead of the offers to a banned account", async () => {
    signIn(true);
    openShop();

    expect(await screen.findByText(BAN_NOTICE)).toBeInTheDocument();
    expect(screen.queryByText("Top Up")).not.toBeInTheDocument();
    expect(screen.queryByText("Power-ups")).not.toBeInTheDocument();
  });
});

describe.each([
  ["classic", <ClassicQuestionSubmissionForm key="c" />, "Submit Question"],
  ["knowledge", <KnowledgeQuestionSubmissionForm key="k" />, "Submit Question"]
])("%s question submission", (_, form, submitLabel) => {
  it("shows the form to an account that is not banned", () => {
    signIn(false);
    renderAt("/", "/", form);

    expect(screen.getByText(submitLabel)).toBeInTheDocument();
    expect(screen.queryByText(BAN_NOTICE)).not.toBeInTheDocument();
  });

  it("shows the ban message instead of the form to a banned account", () => {
    signIn(true);
    renderAt("/", "/", form);

    expect(screen.getByText(BAN_NOTICE)).toBeInTheDocument();
    expect(screen.queryByText(submitLabel)).not.toBeInTheDocument();
  });
});

describe("friend requests in the friends list", () => {
  const incoming = { mutual: [], incoming: [{ username: "asker" }] };

  const openIncoming = async () => {
    global.fetch.mockResolvedValue(reply(incoming));
    renderAt(
      "/profile/testuser/friends",
      "/profile/:username/friends",
      <FriendsList />
    );
    fireEvent.click(await screen.findByText(/Incoming Friend Requests/));
  };

  it("lets an account that is not banned accept a request", async () => {
    signIn(false);
    await openIncoming();

    expect(await screen.findByText("Accept")).toBeInTheDocument();
  });

  it("shows the ban message instead of Accept to a banned account", async () => {
    signIn(true);
    await openIncoming();

    expect(await screen.findByText(BAN_NOTICE)).toBeInTheDocument();
    expect(screen.queryByText("Accept")).not.toBeInTheDocument();
  });
});

describe("another player's profile", () => {
  const stranger = {
    username: "stranger",
    currency: 0,
    profilePicture: "",
    role: "user",
    friends: [],
    isFriend: false,
    requestSent: false,
    requestReceived: false,
    classicStats: {},
    knowledgeStats: {}
  };

  const openStranger = async (overrides = {}) => {
    global.fetch.mockResolvedValue(reply({ ...stranger, ...overrides }));
    renderAt("/profile/stranger", "/profile/:username", <Profile />);
    await screen.findByText("stranger's Profile");
  };

  it("offers Report Username and Add Friend to an account that is not banned", async () => {
    signIn(false);
    await openStranger();

    expect(screen.getByText("Report Username")).toBeInTheDocument();
    expect(screen.getByText("Add Friend")).toBeInTheDocument();
  });

  it("shows the ban message instead of the report and friend buttons to a banned account", async () => {
    signIn(true);
    await openStranger();

    await waitFor(() =>
      expect(screen.getByText(BAN_NOTICE)).toBeInTheDocument()
    );
    expect(screen.queryByText("Report Username")).not.toBeInTheDocument();
    expect(screen.queryByText("Add Friend")).not.toBeInTheDocument();
  });

  it("hides Confirm Friend Request from a banned account", async () => {
    signIn(true);
    await openStranger({ requestReceived: true });

    expect(
      screen.queryByText("Confirm Friend Request")
    ).not.toBeInTheDocument();
  });

  it("keeps Remove Friend for a banned account", async () => {
    signIn(true);
    await openStranger({ isFriend: true });

    expect(screen.getByText("Remove Friend")).toBeInTheDocument();
  });

  it("keeps Delete Friend Request for a banned account", async () => {
    signIn(true);
    await openStranger({ requestSent: true });

    expect(screen.getByText("Delete Friend Request")).toBeInTheDocument();
  });
});
