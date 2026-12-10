import { describe, expect, it } from "vitest";
import errorReducer, { setError } from "../../src/redux/errorSlice.tsx";

describe("error slice without a message", () => {
  it("keeps an empty message empty, so the popup has nothing to show", () => {
    const state = errorReducer(
      undefined,
      setError({ errorMessage: null, success: true })
    );

    expect(state.errorMessage).toBeNull();
    expect(state.success).toBe(true);
  });
});
