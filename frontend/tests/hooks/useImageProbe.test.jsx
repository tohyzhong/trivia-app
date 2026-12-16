import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useImageProbe } from "../../src/hooks/useImageProbe";

let probes;

beforeEach(() => {
  vi.useFakeTimers();
  probes = [];
  vi.stubGlobal(
    "Image",
    class {
      constructor() {
        probes.push(this);
      }
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useImageProbe", () => {
  it("knows nothing about an empty address", () => {
    const { result } = renderHook(() => useImageProbe("   "));

    act(() => vi.advanceTimersByTime(1000));

    expect(result.current).toBeNull();
    expect(probes).toHaveLength(0);
  });

  it("loads the address only after typing pauses, once", () => {
    const { result, rerender } = renderHook(({ url }) => useImageProbe(url), {
      initialProps: { url: "https://a.test/1" }
    });
    rerender({ url: "https://a.test/12" });
    rerender({ url: "https://a.test/123" });

    act(() => vi.advanceTimersByTime(1000));

    expect(probes.map((p) => p.src)).toEqual(["https://a.test/123"]);
    act(() => probes[0].onload());
    expect(result.current).toBe(true);
  });

  it("forgets the earlier result as soon as the address is edited", () => {
    const { result, rerender } = renderHook(({ url }) => useImageProbe(url), {
      initialProps: { url: "https://a.test/ok.png" }
    });
    act(() => vi.advanceTimersByTime(1000));
    act(() => probes[0].onload());
    expect(result.current).toBe(true);

    rerender({ url: "https://a.test/other.png" });

    expect(result.current).toBeNull();
  });

  it("ignores a late answer for an address that was edited away", () => {
    const { result, rerender } = renderHook(({ url }) => useImageProbe(url), {
      initialProps: { url: "https://a.test/slow.png" }
    });
    act(() => vi.advanceTimersByTime(1000));
    const slow = probes[0];

    rerender({ url: "https://a.test/fast.png" });
    act(() => vi.advanceTimersByTime(1000));
    act(() => probes[1].onerror());
    act(() => slow.onload?.());

    expect(result.current).toBe(false);
  });
});
