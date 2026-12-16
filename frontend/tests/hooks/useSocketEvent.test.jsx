import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSocketEvent } from "../../src/hooks/useSocketEvent.tsx";
import { createFakeSocket } from "../game/fakeSocket";

const socket = createFakeSocket();
vi.mock("../../src/context/useSocket", () => ({
  useSocket: () => socket
}));

const Listener = ({ handler }) => {
  useSocketEvent("ping", handler);
  return null;
};

describe("useSocketEvent", () => {
  it("passes the event's arguments to the handler", () => {
    const handler = vi.fn();
    render(<Listener handler={handler} />);

    socket.fire("ping", "a", 2);

    expect(handler).toHaveBeenCalledWith("a", 2);
  });

  it("calls the newest handler without listening again", () => {
    const first = vi.fn();
    const second = vi.fn();
    const on = vi.spyOn(socket, "on");
    const { rerender } = render(<Listener handler={first} />);

    rerender(<Listener handler={second} />);
    socket.fire("ping");

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(on).toHaveBeenCalledTimes(1);
    on.mockRestore();
  });

  it("removes only its own listener when it unmounts", () => {
    const others = vi.fn();
    const mine = vi.fn();
    socket.on("ping", others);
    const { unmount } = render(<Listener handler={mine} />);

    unmount();
    socket.fire("ping");

    expect(mine).not.toHaveBeenCalled();
    expect(others).toHaveBeenCalledTimes(1);
    socket.off("ping", others);
  });
});
