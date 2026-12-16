import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderHook } from "@testing-library/react";
import { useBackdropClose } from "../../src/components/game/useBackdropClose";

const pressBackdrop = () =>
  fireEvent.mouseDown(document.querySelector(".cover"));

const openPopup = (close) =>
  renderHook(({ onClose }) => useBackdropClose(".cover", ".dialog", onClose), {
    initialProps: { onClose: close }
  });

beforeEach(() => {
  document.body.innerHTML =
    '<div class="cover"><div class="dialog"></div></div>';
});

describe("closing a popup with a press on its backdrop", () => {
  it("runs only the close the popup was last given", () => {
    const earlier = vi.fn();
    const latest = vi.fn();
    const { rerender } = openPopup(earlier);
    rerender({ onClose: latest });

    pressBackdrop();

    expect(latest).toHaveBeenCalledTimes(1);
    expect(earlier).not.toHaveBeenCalled();
  });

  it("does nothing once the popup is gone", () => {
    const close = vi.fn();
    openPopup(close).unmount();

    pressBackdrop();

    expect(close).not.toHaveBeenCalled();
  });
});
