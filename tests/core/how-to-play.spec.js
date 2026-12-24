import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { isPhone, openMenu, rectOf } from "../utils/phone";

const TABS = [
  "Solo Classic",
  "Solo Knowledge",
  "Co-op Classic",
  "Co-op Knowledge",
  "Versus Classic",
  "Versus Knowledge"
];

// A browser that has not seen the dialog.
test.use({ howToPlaySeen: false });

test(
  "How to play shows on the first visit to the game page and stays closed after",
  { tag: "@core" },
  async ({ page, checkA11y }) => {
    await loginViaAPI(page, 1);
    const dialog = page.getByRole("dialog", { name: "How to play" });
    await expect(dialog).toBeVisible();
    const tabs = dialog.getByRole("tab");
    await expect(tabs).toHaveCount(TABS.length);
    for (const name of TABS) {
      await expect(
        dialog.getByRole("tab", { name, exact: true })
      ).toBeVisible();
    }
    await expect(
      dialog.getByRole("tab", { name: "Solo Classic" })
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      dialog.getByRole("heading", { name: "Solo Classic", exact: true })
    ).toBeVisible();
    await expect(
      dialog.getByText(
        "Answer multiple-choice questions about memes in a timed format."
      )
    ).toBeVisible();
    await checkA11y(page);

    // Each tab shows its own mode's goal, controls and scoring.
    await dialog.getByRole("tab", { name: "Versus Knowledge" }).click();
    await expect(
      dialog.getByRole("tab", { name: "Versus Knowledge" })
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      dialog.getByText(
        "Compete against your friends and test your knowledge with open-ended questions."
      )
    ).toBeVisible();
    await expect(
      dialog.getByText("Enter your answer before the time runs out")
    ).toBeVisible();

    // Arrow keys move between tabs, as the tablist promises.
    const first = dialog.getByRole("tab", { name: "Solo Classic" });
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      dialog.getByRole("tab", { name: "Solo Knowledge" })
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      dialog.getByRole("tab", { name: "Solo Knowledge" })
    ).toBeFocused();

    await dialog.getByRole("button", { name: "Got it" }).click();
    await expect(dialog).toBeHidden();

    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Play", exact: true })
    ).toBeVisible();
    await expect(dialog).toBeHidden();

    // The navigation brings the dialog back on any page, and takes the focus back afterwards.
    await page.goto("/about");
    await openMenu(page);
    const entry = page.getByRole("button", { name: "How to play" });
    const help = page.getByRole("link", { name: "Help", exact: true });
    if (!isPhone(page)) {
      expect((await rectOf(entry)).top).toBe((await rectOf(help)).top);
    }
    await entry.focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(entry).toBeFocused();
  }
);
