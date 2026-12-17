import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";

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
  }
);
