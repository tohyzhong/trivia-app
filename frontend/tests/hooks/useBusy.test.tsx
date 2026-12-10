import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useBusy } from "../../src/hooks/useBusy";

// An action the test finishes by hand.
function heldAction() {
  let release: () => void;
  const action = vi.fn(
    () => new Promise<void>((resolve) => (release = resolve))
  );
  return { action, release: () => release() };
}

describe("useBusy", () => {
  it("is busy while the action runs and free once it ends", async () => {
    const { result } = renderHook(() => useBusy());
    const { action, release } = heldAction();
    expect(result.current.busy).toBe(false);

    act(() => {
      result.current.run(action);
    });
    expect(result.current.busy).toBe(true);

    await act(async () => release());
    expect(result.current.busy).toBe(false);
  });

  it("ignores a second call while the first is running, then accepts one after", async () => {
    const { result } = renderHook(() => useBusy());
    const { action, release } = heldAction();

    act(() => {
      result.current.run(action);
      result.current.run(action);
    });
    expect(action).toHaveBeenCalledTimes(1);

    await act(async () => release());
    act(() => {
      result.current.run(action);
    });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("is free again when the action fails", async () => {
    const { result } = renderHook(() => useBusy());
    const failing = vi.fn(async () => {
      throw new Error("payment refused");
    });

    await act(async () => {
      await result.current.run(failing).catch(() => {});
    });

    expect(result.current.busy).toBe(false);
    await act(async () => {
      await result.current.run(failing).catch(() => {});
    });
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
