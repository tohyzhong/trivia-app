import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { isPhone, rectOf } from "../utils/phone";

// The longest name a new account may take, in the widest letter.
const WIDEST_NAME = "W".repeat(16);

const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Nothing of the item is cut off, sideways or at the foot. */
async function expectWhole(item) {
  const { sideways, below, width } = await item.evaluate((element) => ({
    sideways: element.scrollWidth - element.clientWidth,
    below: element.scrollHeight - element.clientHeight,
    width: element.getBoundingClientRect().width
  }));
  const label = `${await item.textContent()}, ${width} px wide`;
  expect(sideways, `${label}: px cut sideways`).toBeLessThanOrEqual(1);
  expect(below, `${label}: px cut at the foot`).toBeLessThanOrEqual(1);
}

/** The sheet's entries: inside the screen, at a desktop control's height, in one centred column. */
async function expectSheet(page, width) {
  const sheet = page.getByRole("dialog", { name: "Menu" });
  const logout = sheet.getByRole("button", { name: "Logout" });
  for (const entry of [
    logout,
    sheet.getByRole("button", { name: "How to play" })
  ]) {
    const box = await rectOf(entry);
    expect(box.right).toBeLessThanOrEqual(width);
    expect(box.bottom).toBeLessThanOrEqual(page.viewportSize().height);
    expect(Math.round(box.height)).toBe(40);
    expect(box.width).toBeLessThanOrEqual(480);
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
  }
}

test.describe("Navigation between a phone and a wide screen", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(isPhone(page), "the widths are set by the test");
    await loginViaAPI(page, 1);
  });

  for (const width of [768, 1000]) {
    test(
      `the menu holds every way at ${width} px`,
      { tag: "@core" },
      async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/about");
        const menu = page.getByRole("button", { name: "Menu", exact: true });
        await expect(menu).toBeVisible();
        await expect(page.getByRole("link", { name: "Home" })).toHaveCount(0);
        expect(Math.round((await rectOf(menu)).height)).toBe(40);

        await menu.click();
        await expectSheet(page, width);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      }
    );
  }

  // The breakpoint is calculated from text widths: the widest bar is measured here.
  test(
    "the bar holds its widest state in one row at the breakpoint",
    { tag: "@core" },
    async ({ page }) => {
      const width = 1536;
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/about");
      const name = page.locator("nav.navbar .username");
      await name.evaluate(
        (link, widest) => (link.textContent = widest),
        WIDEST_NAME
      );

      // nothing cut off, nothing wrapped inside its own box, nothing past the edge
      for (const item of await page
        .locator("nav.navbar :is(a, button):visible:not(.username)")
        .all()) {
        await expectWhole(item);
        expect((await rectOf(item)).right).toBeLessThanOrEqual(width);
      }
      // The name alone may be cut, sideways and with an ellipsis, on one line. The font is the
      // system's, so how much differs between machines.
      await expect(name).toHaveCSS("text-overflow", "ellipsis");
      const box = await rectOf(name);
      expect(box.height, "one line").toBeLessThanOrEqual(24);
      expect(box.width, "width left to the name").toBeGreaterThanOrEqual(160);
      expect(box.width).toBeLessThanOrEqual(240);
      expect(box.right).toBeLessThanOrEqual(width);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  );
});
