import "@testing-library/jest-dom";
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { open, stubServer, won } from "./dailyHarness";

afterEach(() => {
  vi.unstubAllGlobals();
});

const failure = (name) => Object.assign(new Error(name), { name });

describe("sharing the result", () => {
  // jsdom has neither; each case gives the browser what it has.
  const browser = ({ share, writeText }) => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: share
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: writeText && { writeText }
    });
  };
  const ok = () => vi.fn().mockResolvedValue(undefined);
  const no = (name) => vi.fn().mockRejectedValue(failure(name));

  const share = async (has) => {
    browser(has);
    stubServer({ "GET /api/daily/today": [won] });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Share" }));
  };
  const said = (message) => screen.findByText(message);

  it("hands the server's text to the share sheet when there is one", async () => {
    const sheet = ok();
    const writeText = ok();
    await share({ share: sheet, writeText });

    expect(await said("Shared.")).toBeInTheDocument();
    expect(sheet).toHaveBeenCalledWith({ text: won.share });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the text where there is no share sheet", async () => {
    const writeText = ok();
    await share({ writeText });

    expect(await said("Copied.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(won.share);
  });

  it("copies the text when the share sheet fails", async () => {
    const writeText = ok();
    await share({ share: no("NotAllowedError"), writeText });

    expect(await said("Copied.")).toBeInTheDocument();
  });

  it("copies nothing when the player closes the share sheet", async () => {
    const writeText = ok();
    await share({ share: no("AbortError"), writeText });

    expect(await said("Not shared.")).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  });

  it.each([
    ["the clipboard refuses", { writeText: no("NotAllowedError") }],
    ["there is no clipboard", {}]
  ])("asks the player to copy by hand when %s", async (_, has) => {
    await share(has);

    expect(
      await said("Could not copy. Select the text above and copy it.")
    ).toBeInTheDocument();
  });
});
