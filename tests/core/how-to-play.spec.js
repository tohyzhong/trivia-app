import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { isPhone, openMenu, rectOf } from "../utils/phone";

/** Each card 24 from the next, in the row of a wide screen or the column of a phone. */
async function expectCardsApart(page, cards) {
  const items = await cards.getByRole("listitem").all();
  const [first, second] = await Promise.all(items.map(rectOf));
  const gap = isPhone(page)
    ? second.top - first.bottom
    : second.left - first.right;
  expect(Math.round(gap)).toBe(24);
}

// A browser that has not seen the cards.
test.use({ howToPlaySeen: false });

test(
  "How to play shows on the first visit to the game page and stays closed after",
  { tag: "@core" },
  async ({ page, checkA11y }) => {
    await loginViaAPI(page, 1);
    const cards = page.getByRole("dialog", { name: "How to play" });
    await expect(cards).toBeVisible();
    await expect(cards.getByRole("listitem")).toHaveCount(3);
    await checkA11y(page);

    await cards.getByRole("button", { name: "Got it" }).click();
    await expect(cards).toBeHidden();

    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Welcome to The Rizz Quiz" })
    ).toBeVisible();
    await expect(cards).toBeHidden();

    // The navigation brings the cards back on any page, and takes the focus back afterwards.
    await page.goto("/about");
    await openMenu(page);
    const entry = page.getByRole("button", { name: "How to play" });
    const help = page.getByRole("link", { name: "Help", exact: true });
    if (!isPhone(page)) {
      expect((await rectOf(entry)).top).toBe((await rectOf(help)).top);
    }
    await entry.focus();
    await page.keyboard.press("Enter");
    await expect(cards).toBeVisible();
    await expectCardsApart(page, cards);
    await page.keyboard.press("Escape");
    await expect(cards).toBeHidden();
    await expect(entry).toBeFocused();
  }
);
