import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { useLobbySocketRedirect } from "../../src/hooks/useLobbySocketRedirect.tsx";
import { createFakeSocket } from "../game/fakeSocket";

const context = vi.hoisted(() => ({ socket: null }));
vi.mock("../../src/context/SocketContext", () => ({
  useSocket: () => context.socket
}));

const Probe = () => {
  useLobbySocketRedirect();
  return <output data-testid="path">{useLocation().pathname}</output>;
};

const tree = () => (
  <Provider store={store}>
    <MemoryRouter initialEntries={["/play/join/abc123"]}>
      <Probe />
    </MemoryRouter>
  </Provider>
);

afterEach(() => {
  context.socket = null;
});

describe("a join request answered after the socket was created", () => {
  it("sends the player to the lobby page when the socket arrives after the first render", async () => {
    const { rerender } = render(tree());
    context.socket = createFakeSocket();

    rerender(tree());
    await act(async () => context.socket.fire("approveUser", "abc123"));

    expect(screen.getByTestId("path")).toHaveTextContent("/play/abc123");
  });
});
