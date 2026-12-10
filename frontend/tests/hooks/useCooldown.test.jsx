import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useCooldown } from "../../src/hooks/useCooldown.tsx";

const KEY = "cooldown-test";
const NOW = new Date("2026-01-01T12:00:00Z");

describe("useCooldown", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("has nothing remaining when the action was never triggered", () => {
    const { result } = renderHook(() => useCooldown(KEY, 60000));
    expect(result.current.remaining).toBe(0);
  });

  it("resumes a cooldown that was started 20 seconds ago", () => {
    localStorage.setItem(KEY, String(NOW.getTime() - 20000));
    const { result } = renderHook(() => useCooldown(KEY, 60000));
    expect(result.current.remaining).toBe(40000);
  });

  it("has nothing remaining once the stored cooldown has passed", () => {
    localStorage.setItem(KEY, String(NOW.getTime() - 61000));
    const { result } = renderHook(() => useCooldown(KEY, 60000));
    expect(result.current.remaining).toBe(0);
  });

  it("starts a full cooldown on trigger, counts down each second and ends at zero", () => {
    const { result } = renderHook(() => useCooldown(KEY, 3000));

    act(() => result.current.triggerCooldown());
    expect(result.current.remaining).toBe(3000);
    expect(localStorage.getItem(KEY)).toBe(String(NOW.getTime()));

    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.remaining).toBe(2000);

    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.remaining).toBe(0);
  });
});
