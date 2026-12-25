import { test, expect } from "../fixtures";
import { loginViaAPI, loginAdminViaAPI } from "../utils/login";
import { lockIn } from "../utils/round";
import { openMenu, openSection } from "../utils/phone";

// The seeded Knowledge question of difficulty 1 whose name players misspell.
const TARGET = "E2E Alias Target";
// Both projects run on one seeded database, and a spelling is accepted only once: each takes its own.
const SPELLINGS = {
  "desktop-1080": "e2e alias targte",
  "phone-390": "e2e alias targt"
};
// Every playable Knowledge question of difficulty 1 in the seed: two of the bank, the daily
// picture question, the one that answers "Correct Answer" and the target. A lobby asking for more
// than there are does not start, and fewer than there are may not draw the target.
const QUESTIONS = 5;

/**
 * Plays a solo Knowledge match over the difficulty-1 questions, typing `spelling` at every one,
 * and hands the answer row of the target question to `judge` while its reveal is shown.
 */
async function playTargetQuestion(page, player, spelling, judge) {
  await loginViaAPI(page, player);
  await page.getByRole("button", { name: "Play Solo!" }).click();
  await page.getByRole("heading", { name: "Knowledge", exact: true }).click();
  await openSection(page, "Settings");
  await page.locator('input[name="numQuestions"]').fill(String(QUESTIONS));
  await page.locator('input[name="difficulty"]').fill("1");
  await page.locator('input[name="timePerQuestion"]').fill("30");
  await page.getByRole("button", { name: "Update Settings" }).click();
  await expect(page.getByText("Settings saved successfully.")).toBeVisible();
  await openSection(page, "Players");
  await page.getByRole("button", { name: "Ready", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ready", exact: true })
  ).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();

  let judged = false;
  // The draw takes them all, so one round is the target's.
  for (let round = 1; round <= QUESTIONS; round++) {
    await expect(
      page.getByText(`Question ${round} / ${QUESTIONS}`)
    ).toBeVisible();
    const answer = page.getByPlaceholder("Meme Name");
    await answer.fill(spelling);
    // Enter with no suggestion highlighted sends the typed text.
    await answer.press("Enter");
    await lockIn(page);

    const key = page.getByRole("region", { name: "Correct answer" });
    await expect(key).toBeVisible();
    if ((await key.textContent()).includes(TARGET)) {
      await judge(
        page.getByRole("list", { name: "Answers" }).getByRole("listitem")
      );
      judged = true;
    }
    await page
      .getByRole("button", {
        name: round === QUESTIONS ? /Results/ : /Next Question/
      })
      .click();
  }
  expect(judged).toBe(true);
}

test.describe("Play signals", () => {
  test(
    "a spelling an admin accepts scores when the question is played again",
    { tag: "@core" },
    async ({ browser, auditScreen }, testInfo) => {
      const spelling = SPELLINGS[testInfo.project.name];
      const player = testInfo.project.name === "phone-390" ? 2 : 1;
      const contexts = [];
      const newPage = async () => {
        const context = await browser.newContext();
        contexts.push(context);
        return context.newPage();
      };

      await playTargetQuestion(
        await newPage(),
        player,
        spelling,
        async (row) => {
          await expect(row).toContainText("Close");
        }
      );

      const admin = await newPage();
      await loginAdminViaAPI(admin);
      await openMenu(admin);
      await expect(admin.getByRole("button", { name: "Logout" })).toBeVisible();
      await admin.goto("/question-request/admin-dashboard");
      // the tab strip from the keyboard alone
      await admin.getByRole("tab", { name: "Questions" }).focus();
      await admin.keyboard.press("ArrowRight");
      await expect(
        admin.getByRole("tab", { name: "Play signals" })
      ).toBeFocused();
      await admin.keyboard.press("Enter");
      const wrongKey = admin
        .getByRole("region", { name: "Possible wrong answer key" })
        .getByRole("row")
        .filter({ hasText: "Corpus signal question with a wrong key?" });
      await expect(wrongKey).toBeVisible();
      // every section has its list before the screen is measured
      await expect(admin.getByText("Loading…")).toHaveCount(0);
      await auditScreen(admin, "admin-signals-classic");

      // Edit question hands the signal's question to the Questions tab.
      await wrongKey.getByRole("button", { name: "Edit question" }).click();
      const questions = admin.getByRole("tab", { name: "Questions" });
      await expect(questions).toHaveAttribute("aria-selected", "true");
      await expect(questions).toBeFocused();
      await expect(
        admin.getByRole("region", { name: "Question Details" })
      ).toContainText("Corpus signal question with a wrong key?");

      await admin.getByRole("tab", { name: "Play signals" }).click();
      await admin.getByRole("button", { name: "Knowledge" }).click();
      const suggestion = admin
        .getByRole("region", { name: "Suggested accepted spelling" })
        .getByRole("row")
        .filter({ hasText: `“${spelling}”` });
      await expect(suggestion).toBeVisible();
      await expect(admin.getByText("Loading…")).toHaveCount(0);
      await auditScreen(admin, "admin-signals-knowledge");
      await suggestion.getByRole("button", { name: "Apply" }).click();
      await expect(suggestion).toHaveCount(0);

      await playTargetQuestion(
        await newPage(),
        player,
        spelling,
        async (row) => {
          await expect(
            row.getByLabel("Correct", { exact: true })
          ).toBeVisible();
        }
      );
      await Promise.all(contexts.map((context) => context.close()));
    }
  );
});
