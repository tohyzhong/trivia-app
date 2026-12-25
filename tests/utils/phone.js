import { expect } from "@playwright/test";

// The phone layout keeps some controls behind the menu button, in a folded lobby section or in the
// chat sheet. Each step shows them there and does nothing on a wide screen.
export const isPhone = (page) => page.viewportSize().width < 768;

async function expand(toggle) {
  if ((await toggle.getAttribute("aria-expanded")) === "false") {
    await toggle.click();
  }
}

/** A measure of the element as it is drawn now. */
export const rectOf = (locator) =>
  locator.evaluate((element) => element.getBoundingClientRect().toJSON());

/** The contrast of an element's text against the first painted ground under it. */
export const contrastOf = (locator) =>
  locator.evaluate((element) => {
    const channels = (colour) => colour.match(/[\d.]+/g).map(Number);
    const luminance = (colour) => {
      const [r, g, b] = channels(colour).map((value) =>
        value / 255 <= 0.03928
          ? value / 255 / 12.92
          : ((value / 255 + 0.055) / 1.055) ** 2.4
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let ground = element;
    // an unpainted element lets its parent's ground through
    while (channels(getComputedStyle(ground).backgroundColor)[3] === 0) {
      ground = ground.parentElement;
    }
    const painted = getComputedStyle(ground).backgroundColor;
    if ((channels(painted)[3] ?? 1) < 1) {
      throw new Error(`contrast over a see-through ground: ${painted}`);
    }
    const [light, dark] = [
      luminance(getComputedStyle(element).color),
      luminance(getComputedStyle(ground).backgroundColor)
    ].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  });

/** A name shown whole on one line: no second line, and nothing cut off. */
export async function expectOneLine(locator) {
  const { height, cut } = await locator.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    cut: element.scrollWidth - element.clientWidth
  }));
  expect(height, "height of one line").toBeLessThanOrEqual(32);
  expect(cut, "width cut off").toBeLessThanOrEqual(0);
}

/** The navigation: Play, the pages, the profile link and Logout. */
export async function openMenu(page) {
  // Behind the menu button below the navigation's breakpoint, wider than a phone's.
  if (page.viewportSize().width < 1536) {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  }
}

/** A lobby section, "Players" or "Settings"; opening one folds the other. */
export async function openSection(page, name) {
  if (isPhone(page)) {
    await expand(page.getByRole("button", { name, exact: true }));
  }
}

export async function openChat(page) {
  if (isPhone(page)) await expand(page.getByRole("button", { name: /^Chat/ }));
}

export async function closeChat(page) {
  if (isPhone(page)) {
    await page.getByRole("button", { name: "Close chat" }).click();
  }
}

/** Waits for a game screen's entrance fade to end: a screen is measured once it has settled. */
export async function settle(page) {
  if (isPhone(page)) {
    await expect(page.locator("div:has(> .game-lobby-full)")).toHaveCSS(
      "opacity",
      "1"
    );
  }
}
