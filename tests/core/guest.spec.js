import { test, expect } from "../fixtures";
import { lockIn } from "../utils/round";
import { openSection } from "../utils/phone";

const QUESTIONS = 3;
const BANNER = "Playing as guest - sign up to keep your scores";

test.describe("Guest play", () => {
  test(
    "a visitor starts as a guest and plays a solo Classic match to the end",
    { tag: "@core" },
    async ({ page, checkA11y }) => {
      await page.goto("/auth/login");
      await expect(
        page.getByRole("button", { name: "Play as guest" })
      ).toBeVisible();
      await checkA11y(page);

      await page.goto("/");
      const play = page.getByRole("button", { name: "Play as Guest" });
      await expect(play).toBeVisible();
      await checkA11y(page);
      await play.click();

      await expect(page).toHaveURL(/\/play$/);
      await expect(page.getByRole("link", { name: BANNER })).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Play Solo!" })
      ).toBeVisible();
      await expect(
        page.getByText("Co-op and versus need an account.")
      ).toBeVisible();
      const shop = page.getByRole("button", {
        name: "Sign up to use the shop"
      });
      await expect(shop).toBeVisible();
      const { width, height } = await shop.boundingBox();
      const least = page.viewportSize().width < 768 ? 44 : 24;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(least);
      await checkA11y(page);

      await page.getByRole("button", { name: "Play Solo!" }).click();
      await page.getByRole("heading", { name: "Classic", exact: true }).click();

      await expect(page.getByTitle("Hint Boost")).toHaveCount(0);
      await expect(
        page.getByPlaceholder("Type your message here...")
      ).toHaveCount(0);

      await openSection(page, "Settings");
      await page.locator('input[name="numQuestions"]').fill(String(QUESTIONS));
      await page.getByLabel("General").uncheck();
      await page.getByLabel("Testing").check();
      await page.getByRole("button", { name: "Update Settings" }).click();
      await expect(
        page.getByText("Settings saved successfully.")
      ).toBeVisible();

      await openSection(page, "Players");
      await page.getByRole("button", { name: "Ready", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Ready", exact: true })
      ).toBeVisible();
      await page.getByRole("button", { name: "Start" }).click();

      for (let question = 1; question <= QUESTIONS; question++) {
        await expect(
          page.getByText(`Question ${question} / ${QUESTIONS}`)
        ).toBeVisible();
        const correct = page.getByRole("button", {
          name: "Correct Answer",
          exact: true
        });
        await correct.click();
        await lockIn(page);
        await expect(correct).toHaveClass(/correct/);
        await page
          .getByRole("button", {
            name: question === QUESTIONS ? /Back to Lobby/ : /Next Question/
          })
          .click();
      }

      await expect(
        page.getByRole("heading", { name: /Lobby Settings - Classic/ })
      ).toBeVisible();
    }
  );
});
