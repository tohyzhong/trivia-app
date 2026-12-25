import "@testing-library/jest-dom";
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import {
  ACCOUNT,
  asGuest,
  fakeFetch,
  open,
  reset
} from "../utils/guestHarness";

const { socket } = vi.hoisted(() => {
  const socket = {
    on: vi.fn(),
    off: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    timeout: () => ({ emitWithAck: () => new Promise(() => {}) })
  };
  socket.disconnect.mockReturnValue(socket);
  return { socket };
});
vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));
vi.mock("../../src/components/authentication/Authentication", () => ({
  default: () => <div>sign-in page</div>
}));

beforeEach(reset);
afterEach(() => {
  vi.unstubAllGlobals();
});

const dailyCalls = () =>
  fakeFetch.mock.calls
    .map(([url]) => new URL(url).pathname)
    .filter((path) => path.startsWith("/api/daily"));

describe.each(["/daily", "/daily/archive"])("a direct link to %s", (path) => {
  it("sends a signed-out visitor to sign in without reading the page", async () => {
    open(path);

    expect(await screen.findByText("sign-in page")).toBeInTheDocument();
    expect(dailyCalls()).toEqual([]);
  });

  it("does the same for an account whose session has ended", async () => {
    store.dispatch(setUser(ACCOUNT));
    open(path);

    expect(await screen.findByText("sign-in page")).toBeInTheDocument();
    expect(dailyCalls()).toEqual([]);
  });
});

describe("a guest who reloads", () => {
  it("at the archive is offered an account, and the server is not asked for it", async () => {
    asGuest();
    open("/daily/archive");

    expect(
      await screen.findByRole("heading", {
        name: "Past puzzles need an account"
      })
    ).toBeInTheDocument();
    expect(dailyCalls()).toEqual([]);
  });

  it("at /daily reads today's puzzle and stays", async () => {
    asGuest();
    open("/daily");

    await waitFor(() => expect(dailyCalls()).toEqual(["/api/daily/today"]));
    expect(screen.queryByText("sign-in page")).not.toBeInTheDocument();
  });
});
