import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { isPhone } from "../utils/phone";

// The one uploaded picture the seed holds, so it is the puzzle of every day.
const ANSWER = "Daily Gradient";

// A day's puzzle is played once per account, and both sizes share the seeded database.
const accountOf = (testInfo) => (testInfo.project.name === "phone-390" ? 2 : 1);

const picture = (page) => page.getByRole("img", { name: /meme/i });

/** Waits for the stage to arrive: a picture dropped half way would count as a failed request. */
async function stageShown(page, stage) {
  await expect(picture(page)).toHaveAttribute(
    "src",
    new RegExp(`/stage/${stage}$`)
  );
  await expect
    .poll(() =>
      picture(page).evaluate((img) => img.complete && img.naturalWidth > 0)
    )
    .toBe(true);
}

async function guess(page, text) {
  const box = page.getByRole("combobox", { name: "Your guess" });
  // The suggestions come first, so sending the guess cancels no search.
  await Promise.all([
    page.waitForResponse((res) => res.url().includes("/search?")),
    box.fill(text)
  ]);
  await box.press("Enter");
}

async function openDailyFromPlayPage(page) {
  await page.getByRole("link", { name: "Daily Meme" }).click();
  await expect(
    page.getByRole("heading", { name: /^Daily Meme #\d+$/ })
  ).toBeVisible();
}

test.describe("Daily Meme", () => {
  test(
    "an account solves today's puzzle, shares it and finds it in the archive",
    { tag: "@core" },
    async ({ page, auditScreen }, testInfo) => {
      // Without a share sheet the text is copied, so the clipboard can be read back.
      await page.addInitScript(() => delete Navigator.prototype.share);
      await loginViaAPI(page, accountOf(testInfo));
      // Two steps from the home page: Play Now, then Daily Meme.
      await page.goto("/");
      await page.getByRole("link", { name: "Play Now" }).first().click();
      await openDailyFromPlayPage(page);
      await stageShown(page, 1);

      await guess(page, "Not this one");
      await expect(page.getByText("Guess 2 / 6")).toBeVisible();
      await stageShown(page, 2);
      await guess(page, "Nor this one");
      await expect(page.getByText("Guess 3 / 6")).toBeVisible();
      await stageShown(page, 3);
      await auditScreen(page, "daily-playing");

      await guess(page, ANSWER);
      const result = page.getByRole("region", { name: "Result" });
      await expect(result).toContainText(ANSWER);
      await expect(result).toContainText("Solved in 3 guesses");
      await expect(result).toBeFocused();
      // The phone's result leaves the picture out.
      if (isPhone(page)) {
        await expect(page.locator(".daily-stage img")).toBeHidden();
      } else await stageShown(page, 6);
      const share = page.getByTestId("share-text");
      await expect(share).toContainText("3/6");
      await auditScreen(page, "daily-result");

      await page.getByRole("button", { name: "Share", exact: true }).click();
      await expect(page.getByText("Copied.", { exact: true })).toBeVisible();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      expect(copied).toBe(await share.textContent());

      await page.getByRole("button", { name: "Past puzzles" }).click();
      const today = page.getByRole("row").filter({ hasText: "Today" });
      await expect(today).toContainText("Solved");
      await expect(today).toContainText("3 / 6");
      // The seed has yesterday's puzzle solved at the first guess.
      const past = page.getByRole("row").filter({ hasText: "1 / 6" });
      await expect(past).toContainText("Solved");
      await expect(
        past.getByRole("button", { name: /^View daily/ })
      ).toBeVisible();
      await auditScreen(page, "daily-archive");

      await today.getByRole("button", { name: /^View daily/ }).click();
      await expect(result).toContainText(ANSWER);
    }
  );

  test(
    "a guest loses today's puzzle and is offered an account for past ones",
    { tag: "@core" },
    async ({ page, auditScreen }) => {
      await page.goto("/");
      await page.getByRole("button", { name: "Play as Guest" }).click();
      await openDailyFromPlayPage(page);
      await stageShown(page, 1);

      for (let attempt = 1; attempt <= 5; attempt++) {
        await guess(page, `Wrong guess ${attempt}`);
        await expect(page.getByText(`Guess ${attempt + 1} / 6`)).toBeVisible();
        // The whole picture stays back until the puzzle ends, so stage 5 is the last one here.
        if (attempt < 5) await stageShown(page, attempt + 1);
      }
      await guess(page, "Wrong guess 6");
      await expect(page.getByRole("region", { name: "Result" })).toContainText(
        "Not solved"
      );
      await expect(page.getByTestId("share-text")).toContainText("X/6");
      const daily = page.locator(".daily");
      await expect(
        daily.getByRole("link", { name: "Sign up", exact: true })
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Past puzzles" })
      ).toHaveCount(0);
      await auditScreen(page, "daily-guest-result");

      await page.goto("/daily/archive");
      await expect(
        page.getByRole("heading", { name: "Past puzzles need an account" })
      ).toBeVisible();
      await expect(page.getByRole("table")).toHaveCount(0);
      await auditScreen(page, "daily-guest-archive");
    }
  );

  test(
    "a direct link sends a signed-out visitor to sign in without reading the page",
    { tag: "@core" },
    async ({ page }) => {
      const asked = [];
      page.on("request", (request) => {
        if (request.url().includes("/api/daily")) asked.push(request.url());
      });

      await page.goto("/daily/archive");

      await expect(page).toHaveURL(/\/auth\/login/);
      await page.waitForLoadState("networkidle");
      expect(asked).toEqual([]);
    }
  );
});
