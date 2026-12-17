import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { lockIn } from "../utils/round";
import { openSection } from "../utils/phone";

const QUESTIONS = 3;

// Opens a solo lobby of the given mode, saves the settings and starts the match.
async function startSolo(page, mode, { seconds, community = false }) {
  await loginViaAPI(page, 1);
  await page.getByRole("button", { name: "Play Solo!" }).click();
  await page.getByRole("heading", { name: mode, exact: true }).click();

  await openSection(page, "Settings");
  await page.locator('input[name="numQuestions"]').fill(String(QUESTIONS));
  await page.locator('input[name="timePerQuestion"]').fill(String(seconds));
  if (community) {
    await page.locator('input[name="community"]').check();
  } else {
    await page.getByLabel("General").uncheck();
    await page.getByLabel("Testing").check();
  }
  await page.getByRole("button", { name: "Update Settings" }).click();
  await expect(page.getByText("Settings saved successfully.")).toBeVisible();

  await openSection(page, "Players");
  await page.getByRole("button", { name: "Ready", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ready", exact: true })
  ).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText(`Question 1 / ${QUESTIONS}`)).toBeVisible();
}

const advanceButton = (page, question) =>
  page.getByRole("button", {
    name: question === QUESTIONS ? /Back to Lobby/ : /Next Question/
  });

test.describe("Solo matches", () => {
  test(
    "a solo Classic match runs to the end and returns to the lobby",
    {
      tag: "@core"
    },
    async ({ page }) => {
      await startSolo(page, "Classic", { seconds: 30 });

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
        await advanceButton(page, question).click();
      }

      await expect(
        page.getByRole("heading", { name: /Lobby Settings - Classic/ })
      ).toBeVisible();
    }
  );

  test(
    "a solo Knowledge match accepts a suggested answer each question",
    {
      tag: "@core"
    },
    async ({ page }) => {
      await startSolo(page, "Knowledge", { seconds: 30, community: true });

      for (let question = 1; question <= QUESTIONS; question++) {
        await expect(
          page.getByText(`Question ${question} / ${QUESTIONS}`)
        ).toBeVisible();
        const answer = page.getByPlaceholder("Meme Name");
        await answer.fill("Corr");
        await page
          .getByRole("option", { name: "Correct Answer", exact: true })
          // the test bank lists the same answer for several questions
          .first()
          .click();
        await expect(answer).toHaveValue("Correct Answer");
        await page.getByRole("button", { name: "Confirm" }).click();
        await lockIn(page);

        await expect(
          page.getByRole("region", { name: "Correct answer" })
        ).toContainText("Correct Answer");
        await expect(
          page.getByRole("list", { name: "Answers" }).getByRole("listitem")
        ).toContainText("Correct Answer");
        await advanceButton(page, question).click();
      }

      await expect(
        page.getByRole("heading", { name: /Lobby Settings - Knowledge/ })
      ).toBeVisible();
    }
  );

  test(
    "using a power-up lowers its stock by one",
    {
      tag: "@core"
    },
    async ({ page }) => {
      await startSolo(page, "Classic", { seconds: 60 });

      const hint = page.getByTitle("Hint Boost");
      const stock = hint.locator("span");
      const before = Number(await stock.innerText());
      expect(before).toBeGreaterThanOrEqual(1);

      await hint.click();

      await expect(stock).toHaveText(String(before - 1));
      await expect(page.locator("button.option:disabled")).toHaveCount(2);

      await page.getByRole("button", { name: "Leave" }).click();
    }
  );
});
