import "@testing-library/jest-dom";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import ReportUser from "../../src/components/game/gamelobby/ReportUser.tsx";

const renderReport = (setActive) =>
  render(
    <Provider store={store}>
      <ReportUser username="troll" lobbyId="abc123" setActive={setActive} />
    </Provider>
  );

const reportButton = () =>
  screen.getByRole("button", { name: /report player/i });

afterEach(() => vi.unstubAllGlobals());

describe("ReportUser", () => {
  it("keeps the report button disabled until a reason is ticked", () => {
    renderReport(vi.fn());

    expect(reportButton()).toBeDisabled();

    fireEvent.click(screen.getByLabelText("Spam"));
    expect(reportButton()).toBeEnabled();

    fireEvent.click(screen.getByLabelText("Spam"));
    expect(reportButton()).toBeDisabled();
  });

  it("closes the popup after a report that went through", async () => {
    const setActive = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    );
    renderReport(setActive);

    fireEvent.click(screen.getByLabelText("Cheating"));
    fireEvent.click(reportButton());

    await waitFor(() => expect(setActive).toHaveBeenCalledWith(false));
  });

  it("keeps the popup open when the report is refused", async () => {
    const setActive = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ message: "Too many requests." })
    });
    vi.stubGlobal("fetch", fetchMock);
    renderReport(setActive);

    fireEvent.click(screen.getByLabelText("Cheating"));
    fireEvent.click(reportButton());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(reportButton()).toBeEnabled());
    expect(setActive).not.toHaveBeenCalled();
  });
});
