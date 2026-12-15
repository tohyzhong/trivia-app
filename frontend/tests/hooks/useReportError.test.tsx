import React from "react";
import { renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it } from "vitest";
import store from "../../src/redux/store";
import { useReportError } from "../../src/hooks/useReportError";

describe("useReportError", () => {
  it("puts the error's message in the error popup as a failure", () => {
    const { result } = renderHook(() => useReportError(), {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>
    });

    result.current(new Error("Could not buy the power-up"));

    const { errorMessage, success } = store.getState().error;
    expect(errorMessage).toBe("Could not buy the power-up");
    expect(success).toBe(false);
  });
});
