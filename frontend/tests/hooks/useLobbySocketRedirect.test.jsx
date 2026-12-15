import "@testing-library/jest-dom";
import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { useLobbySocketRedirect } from "../../src/hooks/useLobbySocketRedirect.tsx";
import { createFakeSocket } from "../game/fakeSocket";

const fakeSocket = createFakeSocket();
vi.mock("../../src/context/SocketContext", () => ({
  useSocket: () => fakeSocket
}));

const Probe = () => {
  useLobbySocketRedirect();
  return <output data-testid="path">{useLocation().pathname}</output>;
};

describe("approval of a join request", () => {
  it("sends the player to the lobby page", async () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/join/abc123"]}>
          <Probe />
        </MemoryRouter>
      </Provider>
    );

    await act(async () => fakeSocket.fire("approveUser", "abc123"));

    expect(screen.getByTestId("path")).toHaveTextContent("/play/abc123");
    expect(store.getState().error.success).toBe(true);
  });
});
