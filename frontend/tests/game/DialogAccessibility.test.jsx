import "@testing-library/jest-dom";
import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import ModeSelect from "../../src/components/game/subcomponents/ModeSelect.tsx";
import ReasonPopup from "../../src/components/questionrequest/admin/ReasonPopup";
import ManualCategoryPopup from "../../src/components/questionrequest/admin/ManualCategoryPopup";
import BoardSoundSettings from "../../src/components/leaderboard/BoardSoundSettings";
import BackLink from "../../src/components/BackLink";
import ReportUser from "../../src/components/game/gamelobby/ReportUser";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const submodes = [
  {
    name: "Co-op Classic",
    gameType: "coop-classic",
    description: "",
    image: "x.png"
  }
];

describe("ModeSelect dialog", () => {
  it("is a named dialog with a labelled close, Esc and backdrop close", () => {
    const setActive = vi.fn();
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play"]}>
          <ModeSelect
            mode="Multiplayer Mode"
            submodes={submodes}
            setActive={setActive}
          />
        </MemoryRouter>
      </Provider>
    );
    expect(
      screen.getByRole("dialog", { name: "Multiplayer Mode" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(setActive).toHaveBeenCalledWith(false);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(setActive).toHaveBeenCalledWith(false);

    fireEvent.mouseDown(
      screen.getByRole("dialog", { name: "Multiplayer Mode" }).parentElement
    );
    expect(setActive).toHaveBeenCalledWith(false);
  });
});

const withTrigger = (Popup) => {
  const Harness = () => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open popup
        </button>
        {open && <Popup onCancel={() => setOpen(false)} />}
      </>
    );
  };
  return Harness;
};

describe("admin decision popups", () => {
  it("ReasonPopup: Esc cancels and focus returns to the trigger", () => {
    const Harness = withTrigger((props) => (
      <ReasonPopup
        title="Reason for Rejection"
        confirmLabel="Reject"
        confirmTestId="reject-button"
        busy={false}
        onConfirm={vi.fn()}
        {...props}
      />
    ));
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open popup" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(
      screen.getByRole("dialog", { name: "Reason for Rejection" })
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("ReasonPopup: backdrop click cancels", () => {
    const onCancel = vi.fn();
    render(
      <ReasonPopup
        title="Reason for Rejection"
        confirmLabel="Reject"
        confirmTestId="reject-button"
        busy={false}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );
    fireEvent.mouseDown(
      screen.getByRole("dialog", { name: "Reason for Rejection" }).parentElement
    );
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("ManualCategoryPopup: named dialog, Esc and backdrop cancel", () => {
    const onCancel = vi.fn();
    render(
      <ManualCategoryPopup
        value=""
        onChange={vi.fn()}
        busy={false}
        onApprove={vi.fn()}
        onCancel={onCancel}
      />
    );
    expect(
      screen.getByRole("dialog", { name: "Enter Manual Category" })
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(
      screen.getByRole("dialog", { name: "Enter Manual Category" })
        .parentElement
    );
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});

describe("BoardSoundSettings", () => {
  it("opens from a real button, is a named dialog, Esc closes and focus returns", () => {
    const Harness = () => {
      const [open, setOpen] = useState(false);
      return (
        <Provider store={store}>
          <BoardSoundSettings open={open} setOpen={setOpen} />
        </Provider>
      );
    };
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Game settings" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(
      screen.getByRole("dialog", { name: "Game settings" })
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

describe("BackLink", () => {
  it("is a labelled link to its target", () => {
    render(
      <MemoryRouter>
        <BackLink to="/play" />
      </MemoryRouter>
    );
    const link = screen.getByRole("link", { name: "← Back" });
    expect(link).toHaveAttribute("href", "/play");
  });
});

describe("ReportUser", () => {
  it("is a named dialog with a labelled close and Esc closes it", () => {
    const setActive = vi.fn();
    render(
      <Provider store={store}>
        <ReportUser username="someone" setActive={setActive} lobbyId="l1" />
      </Provider>
    );
    expect(
      screen.getByRole("dialog", { name: "Report User someone" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(setActive).toHaveBeenCalledWith(false);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(setActive).toHaveBeenCalledWith(false);
  });
});
