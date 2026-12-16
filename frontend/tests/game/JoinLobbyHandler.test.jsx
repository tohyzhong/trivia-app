import "@testing-library/jest-dom";
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import JoinLobbyHandler from "../../src/components/game/JoinLobbyHandler.tsx";
import { createFakeSocket } from "./fakeSocket";

const fakeSocket = createFakeSocket();

vi.mock("../../src/context/useSocket", () => ({
  useSocket: () => fakeSocket
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const reply = (status, body) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body)
});

const renderJoinLink = (id = "abc") =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/play/join/${id}`]}>
        <Routes>
          <Route path="/play/join/:lobbyId" element={<JoinLobbyHandler />} />
          <Route path="/play" element={<div>Play home</div>} />
          <Route path="/play/lobbies" element={<div>Lobby list</div>} />
          <Route path="/play/:lobbyId" element={<div>Lobby abc</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

beforeEach(() => {
  global.fetch = vi.fn();
  store.dispatch({ type: "error/clearError" });
});

describe("Join link", () => {
  it("shows a not-found page with a way back when the lobby does not exist", async () => {
    global.fetch.mockResolvedValue(
      reply(404, { message: "No valid lobby found." })
    );

    renderJoinLink();

    expect(
      await screen.findByText("Oops! Lobby Not Found")
    ).toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBe("No valid lobby found.");

    fireEvent.click(screen.getByRole("button", { name: "Back to Home" }));

    expect(await screen.findByText("Play home")).toBeInTheDocument();
  });

  it("shows the not-found page when the server fails", async () => {
    global.fetch.mockResolvedValue(
      reply(500, { message: "Error processing join request." })
    );

    renderJoinLink();

    expect(
      await screen.findByText("Oops! Lobby Not Found")
    ).toBeInTheDocument();
  });

  it("waits for the host after a join request is sent", async () => {
    global.fetch.mockResolvedValue(
      reply(200, { message: "Join request sent." })
    );

    renderJoinLink();

    expect(
      await screen.findByText("Waiting for host to approve your request...")
    ).toBeInTheDocument();
    expect(screen.queryByText("Oops! Lobby Not Found")).not.toBeInTheDocument();
  });

  it("lets the player open the sound settings while waiting for the host", async () => {
    global.fetch.mockResolvedValue(
      reply(200, { message: "Join request sent." })
    );
    renderJoinLink();
    await screen.findByText("Waiting for host to approve your request...");

    fireEvent.click(screen.getByRole("button", { name: "Game settings" }));

    expect(screen.getByText("Overall Sound")).toBeInTheDocument();
  });

  it("sends a link's lobby id as one path segment, whatever characters it holds", async () => {
    global.fetch.mockResolvedValue(
      reply(200, { message: "Join request sent." })
    );

    renderJoinLink("a%2Fb%3Fc%23d");

    await screen.findByText("Waiting for host to approve your request...");
    expect(global.fetch.mock.calls[0][0]).toContain(
      "/api/lobby/requestjoin/a%2Fb%3Fc%23d"
    );
  });

  it("goes straight to the lobby for a player already in it", async () => {
    global.fetch.mockResolvedValue(
      reply(200, { message: "Already in lobby." })
    );

    renderJoinLink();

    await waitFor(() =>
      expect(screen.getByText("Lobby abc")).toBeInTheDocument()
    );
  });

  it("finds the lobby when the approval was sent while the socket was down", async () => {
    global.fetch
      .mockResolvedValueOnce(reply(200, { message: "Join request sent." }))
      .mockResolvedValueOnce(reply(200, { lobbyId: "abc" }));
    renderJoinLink();
    await screen.findByText("Waiting for host to approve your request...");

    await act(async () => fakeSocket.fire("connect"));

    expect(global.fetch.mock.calls[1][0]).toContain("/api/lobby/check");
    expect(await screen.findByText("Lobby abc")).toBeInTheDocument();
  });

  it.each(["kickUser", "rejectUser"])(
    "goes back to the lobby list on %s",
    async (event) => {
      global.fetch.mockResolvedValue(
        reply(200, { message: "Join request sent." })
      );
      renderJoinLink();
      await screen.findByText("Waiting for host to approve your request...");

      await act(async () => fakeSocket.fire(event));

      expect(screen.getByText("Play home")).toBeInTheDocument();
    }
  );

  it("leaves other screens' listeners of the same events in place when it unmounts", async () => {
    global.fetch.mockResolvedValue(
      reply(200, { message: "Join request sent." })
    );
    const elsewhere = vi.fn();
    fakeSocket.on("kickUser", elsewhere);
    const { unmount } = renderJoinLink();
    await screen.findByText("Waiting for host to approve your request...");

    unmount();
    fakeSocket.fire("kickUser");

    expect(elsewhere).toHaveBeenCalledTimes(1);
    fakeSocket.off("kickUser", elsewhere);
  });

  it("keeps waiting when the socket reconnects and the player is still in no lobby", async () => {
    global.fetch
      .mockResolvedValueOnce(reply(200, { message: "Join request sent." }))
      .mockResolvedValueOnce(reply(200, {}));
    renderJoinLink();
    await screen.findByText("Waiting for host to approve your request...");

    await act(async () => fakeSocket.fire("connect"));

    expect(
      screen.getByText("Waiting for host to approve your request...")
    ).toBeInTheDocument();
  });
});

const requestSent = () => reply(200, { message: "Join request sent." });
const cancelButton = () =>
  screen.findByRole("button", { name: "Cancel request" });

describe("Cancel request", () => {
  it("offers nothing to cancel until the request has been sent", async () => {
    global.fetch.mockReturnValue(new Promise(() => {}));

    renderJoinLink();

    expect(
      screen.queryByRole("button", { name: "Cancel request" })
    ).not.toBeInTheDocument();
  });

  it("withdraws the request and returns to the lobby list", async () => {
    global.fetch
      .mockResolvedValueOnce(requestSent())
      .mockResolvedValueOnce(
        reply(200, { message: "Join request withdrawn." })
      );
    renderJoinLink();

    fireEvent.click(await cancelButton());

    expect(await screen.findByText("Lobby list")).toBeInTheDocument();
    const [url, init] = global.fetch.mock.calls[1];
    expect(url).toContain("/api/lobby/withdraw/abc");
    expect(init.method).toBe("POST");
  });

  it("returns to the lobby list and says so when the lobby is gone", async () => {
    global.fetch
      .mockResolvedValueOnce(requestSent())
      .mockResolvedValueOnce(reply(404, { message: "No valid lobby found." }));
    renderJoinLink();

    fireEvent.click(await cancelButton());

    expect(await screen.findByText("Lobby list")).toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBe("No valid lobby found.");
  });

  it("disables the button while its request runs", async () => {
    global.fetch
      .mockResolvedValueOnce(requestSent())
      .mockReturnValueOnce(new Promise(() => {}));
    renderJoinLink();
    const button = await cancelButton();

    fireEvent.click(button);
    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps waiting and says why when the request could not be withdrawn", async () => {
    global.fetch
      .mockResolvedValueOnce(requestSent())
      .mockResolvedValueOnce(
        reply(500, { message: "Error withdrawing join request." })
      );
    renderJoinLink();

    fireEvent.click(await cancelButton());

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "Error withdrawing join request."
      )
    );
    expect(
      screen.getByText("Waiting for host to approve your request...")
    ).toBeInTheDocument();
    expect(await cancelButton()).toBeEnabled();
  });
});

describe("Join link of a lobby the player is already in", () => {
  it("offers no request to cancel", async () => {
    global.fetch.mockResolvedValue(
      reply(200, { message: "Already in lobby." })
    );

    // The location is held still so the screen stays up after it sends the player on.
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/join/abc"]}>
          <Routes location="/play/join/abc">
            <Route path="/play/join/:lobbyId" element={<JoinLobbyHandler />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() =>
      expect(
        screen.queryByText("Waiting for host to approve your request...")
      ).not.toBeInTheDocument()
    );
    expect(
      screen.queryByRole("button", { name: "Cancel request" })
    ).not.toBeInTheDocument();
  });
});
