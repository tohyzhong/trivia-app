import { describe, expect, it } from "vitest";
import errorReducer, {
  clearError,
  setError
} from "../../src/redux/errorSlice.tsx";

const stateAfter = (errorMessage) =>
  errorReducer(undefined, setError({ errorMessage, success: false }));

describe("error slice", () => {
  it("keeps a string message as it is", () => {
    expect(stateAfter("Saved").errorMessage).toBe("Saved");
  });

  it("stores the message of an Error, never the object", () => {
    expect(stateAfter(new TypeError("Failed to fetch")).errorMessage).toBe(
      "Failed to fetch"
    );
  });

  it.each([
    ["an object", { code: 7 }],
    ["undefined", undefined],
    ["an Error without a message", new Error("")]
  ])("stores a readable message for %s", (_, value) => {
    expect(stateAfter(value).errorMessage).toBe("Something went wrong.");
  });

  it("clears the message", () => {
    const shown = stateAfter("Saved");

    expect(errorReducer(shown, clearError()).errorMessage).toBeNull();
  });
});
