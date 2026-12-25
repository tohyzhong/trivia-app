import { test, expect } from "../fixtures";
import { auditPage } from "../../scripts/ui-audit.mjs";
import { loginViaAPI, loginAdminViaAPI } from "../utils/login";
import { lockIn } from "../utils/round";
import { isPhone, openMenu, openSection, rectOf, settle } from "../utils/phone";
const QUESTIONS = 3;
// What the spacing audit finds on the elements of one class.
const findingsOn = async (page, className) =>
  (await auditPage(page, className)).filter(({ selector }) =>
    selector.includes(className)
  );
// Logs in and opens the Classic lobby's settings.
async function openClassicSettings(page) {
  await loginViaAPI(page, 1);
  await page.getByRole("button", { name: "Play Solo!" }).click();
  await page.getByRole("heading", { name: "Classic", exact: true }).click();
  await openSection(page, "Settings");
}
// Opens a solo lobby of the given mode, saves the settings and starts the match.
async function startSolo(
  page,
  mode,
  { seconds, community = false, player = 1, category = "Testing" }
) {
  await loginViaAPI(page, player);
  await page.getByRole("button", { name: "Play Solo!" }).click();
  await page.getByRole("heading", { name: mode, exact: true }).click();
  await openSection(page, "Settings");
  await page.locator('input[name="numQuestions"]').fill(String(QUESTIONS));
  await page.locator('input[name="timePerQuestion"]').fill(String(seconds));
  if (community) {
    await page.locator('input[name="community"]').check();
  } else {
    await page.getByLabel("General").uncheck();
    await page.getByLabel(category).check();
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
/** The report button is as high as the round's button beside it, and big enough to hit. */
async function expectReportButtonHeight(page) {
  const report = page.getByRole("button", { name: "Report this question" });
  await expect(report).toBeVisible();
  const { height } = await rectOf(report);
  const next = await rectOf(page.getByRole("button", { name: /^Ready/ }));
  expect(Math.round(height)).toBe(Math.round(next.height));
  expect(height).toBeGreaterThanOrEqual(isPhone(page) ? 44 : 40);
  expect(Math.round(height)).toBe(isPhone(page) ? 48 : 40);
}
/** A phone's results are read, and tabbed through, from the top bar down. */
async function expectTabFromTheTop(page) {
  if (!isPhone(page)) {
    for (const text of [/^Lobby ID:/, /^Host:/]) {
      await expect(page.getByText(text)).toHaveCSS("font-size", "16px");
    }
    return;
  }
  await expect(page.locator("nav.navbar")).toBeFocused();
  for (const name of [
    "Menu",
    "Leave",
    "Play again",
    "Back to lobby",
    "Share"
  ]) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name, exact: true })).toBeFocused();
  }
}
/** The results a finished match leaves in the lobby, and the way back to it. */
async function closeResults(page, auditScreen) {
  await expect(
    page.getByRole("table", { name: "Final standings" }).getByRole("rowheader")
  ).toHaveCount(1);
  const xp = page.getByRole("region", { name: "Experience" });
  await expect(xp.getByText(/^\+\d+ XP$/)).toBeVisible();
  await expect(xp.getByRole("progressbar")).toBeVisible();
  // the screen fades in on a phone, and a fading screen fails the contrast check
  await settle(page);
  await expectTabFromTheTop(page);
  await auditScreen(page, "results");
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("dialog", { name: "Copied" })).toContainText(
    /The Rizz Quiz - Solo - \d\/\d - /
  );
  await auditScreen(page, "results-share");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Back to lobby" }).click();
}
const advanceButton = (page, question) =>
  page.getByRole("button", {
    name: question === QUESTIONS ? /Results/ : /Next Question/
  });
test.describe("Solo matches", () => {
  test(
    "a solo Classic match runs to the end and returns to the lobby",
    {
      tag: "@core"
    },
    async ({ page, auditScreen }) => {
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
        if (question === 1) {
          await expectReportButtonHeight(page);
          // the label read aloud is no text beside the points
          await expect(page.locator(".reveal-sr").first()).toHaveCSS(
            "opacity",
            "0"
          );
          await settle(page);
          expect(await findingsOn(page, "reveal-sr")).toEqual([]);
        }
        await advanceButton(page, question).click();
      }
      await closeResults(page, auditScreen);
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
    async ({ page, auditScreen }) => {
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
      await closeResults(page, auditScreen);
      await expect(
        page.getByRole("heading", { name: /Lobby Settings - Knowledge/ })
      ).toBeVisible();
    }
  );
  test(
    "a question reported at the reveal tops the admin queue with its count",
    {
      tag: "@core"
    },
    async ({ page, browser }, testInfo) => {
      // A player counts once per question, so each project reports as its own player.
      const player = testInfo.project.name === "phone-390" ? 2 : 1;
      await startSolo(page, "Knowledge", {
        seconds: 5,
        community: true,
        player
      });
      await page
        .getByRole("button", { name: "Report this question" })
        .click({ timeout: 15_000 });
      await page.getByRole("button", { name: "It is not suitable" }).click();
      await expect(page.getByText("Question reported")).toBeVisible();
      await page.getByRole("button", { name: "Leave" }).click();
      const admin = await (await browser.newContext()).newPage();
      await loginAdminViaAPI(admin);
      await openMenu(admin);
      await expect(admin.getByRole("button", { name: "Logout" })).toBeVisible();
      await admin.goto("/question-request/admin-dashboard");
      await admin
        .getByRole("button", { name: "Knowledge", exact: true })
        .last()
        .click();
      const first = admin.locator('.ag-row[row-index="0"]');
      await expect(first.getByText("Not suitable 1")).toBeVisible();
      if (!isPhone(admin)) {
        // the count and the reasons under it start on one edge
        await expect(first.locator(".reports-summary")).toBeVisible();
        expect(await findingsOn(admin, "reports-summary")).toEqual([]);
      }
      // every action is reachable as the queue stands: inside the screen, nothing scrolled sideways
      const actions = first.getByRole("button");
      await expect(actions).toHaveCount(3);
      const { width } = admin.viewportSize();
      for (const action of await actions.all()) {
        const box = await action.boundingBox();
        expect.soft(box.x).toBeGreaterThanOrEqual(0);
        expect.soft(box.x + box.width).toBeLessThanOrEqual(width);
      }
      const hidden = await admin
        .locator(".unapproved-questions-grid .ag-center-cols-viewport")
        .evaluate((grid) => grid.scrollWidth - grid.clientWidth);
      expect.soft(hidden, "width the grid scrolls sideways").toBe(0);
      expect(
        await admin.evaluate(() => document.documentElement.scrollWidth)
      ).toBe(width);
      await first.getByRole("button", { name: "Keep" }).click();
      await expect(admin.getByText("Question kept.")).toBeVisible();
      await expect(admin.getByText("Not suitable 1")).toHaveCount(0);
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

test.describe("A solo match from an imported bank", () => {
  test(
    "a match of an imported bank opens a question's source in a new tab",
    {
      tag: "@core"
    },
    async ({ page, context }) => {
      await startSolo(page, "Classic", {
        seconds: 30,
        category: "Bank Sample"
      });
      await expect(page.getByText("Category: Bank Sample")).toBeVisible();
      await page.locator("button.option").first().click();
      await lockIn(page);
      await expect(page.locator("button.option.correct")).toBeVisible();

      await page.locator(".question-explanation-icon").click();
      const matchUrl = page.url();
      // the run stays on this machine, so the source itself is refused; the request shows where the
      // new tab went
      const [sourceTab] = await Promise.all([
        context.waitForEvent("page"),
        context.waitForEvent("request", (request) =>
          request.url().startsWith("https://en.wikipedia.org/wiki/")
        ),
        page.getByRole("link", { name: "Source: Wikipedia" }).click()
      ]);
      await sourceTab.close();

      await expect(page).toHaveURL(matchUrl);
      // still in the match, whichever round the intermission has reached
      await expect(page.getByText("Category: Bank Sample")).toBeVisible();

      await page.locator(".explanation-popup-close").click();
      await page.getByRole("button", { name: "Leave" }).click();
    }
  );
});

// --color-outline: at least 3 to 1 on the panel and on the dialog.
const OUTLINE = "rgb(138, 151, 166)";

/** Three buttons of one width, the list on the text's edge, and a boundary that shows. */
async function expectDialogLayout(dialog) {
  const widths = await Promise.all(
    ["Save and start", "Undo and start", "Keep editing"].map(async (name) =>
      Math.round((await rectOf(dialog.getByRole("button", { name }))).width)
    )
  );
  expect(new Set(widths).size, `widths ${widths}`).toBe(1);
  await expect(dialog.getByRole("button", { name: "Keep editing" })).toHaveCSS(
    "border-top-color",
    OUTLINE
  );
  // the bullets sit on the heading's edge: an item starts there, and its words after the bullet
  const edge = (await rectOf(dialog.getByRole("heading"))).x;
  const item = dialog.getByRole("listitem").first();
  expect((await rectOf(item)).x).toBe(edge);
  const words = await item.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect().x;
  });
  expect(words).toBeGreaterThan(edge);
}

test.describe("The scoring rules in a lobby", () => {
  test(
    "open from a button, scroll and close by keyboard",
    { tag: "@core" },
    async ({ page, checkA11y }) => {
      await openClassicSettings(page);
      await expect(
        page.getByRole("heading", {
          name: "Lobby Settings - Classic",
          exact: true
        })
      ).toBeVisible();

      const opener = page.getByRole("button", { name: "Scoring rules" });
      const size = await rectOf(opener);
      const least = isPhone(page) ? 44 : 40;
      expect([size.width, size.height]).toEqual([least, least]);
      await opener.focus();
      await page.keyboard.press("Enter");
      const rules = page.getByRole("dialog", { name: "Scoring rules" });
      await expect(rules).toBeVisible();
      await expect(rules.locator(".popup-content")).toBeFocused();
      await checkA11y(page);
      await page.keyboard.press("Escape");
      await expect(rules).toBeHidden();
      await expect(opener).toBeFocused();
      await expect(opener).toHaveCSS("outline-style", "solid");

      await page.getByRole("button", { name: "Leave" }).click();
    }
  );
});

test.describe("Start with settings that are not saved", () => {
  // A new lobby holds 10 questions; the host types 5 and presses Start without saving.
  for (const [answer, questions] of [
    ["Save and start", 5],
    ["Undo and start", 10]
  ]) {
    test(
      `"${answer}" plays a match of ${questions} questions`,
      { tag: "@core" },
      async ({ page }) => {
        await openClassicSettings(page);
        const field = page.locator('input[name="numQuestions"]');
        // Focus first, so any scrolling is done before the field's place is taken.
        await field.focus();
        const place = await field.boundingBox();
        await field.fill("5");
        // The notice must not move the form under the host's pointer.
        await expect(page.getByText("Unsaved changes")).toBeVisible();
        expect(await field.boundingBox()).toEqual(place);
        await expect(
          page.getByRole("button", { name: "Undo Changes" })
        ).toHaveCSS("border-top-color", OUTLINE);
        await openSection(page, "Players");
        await page.getByRole("button", { name: "Ready", exact: true }).click();
        await expect(
          page.getByRole("heading", { name: "Ready", exact: true })
        ).toBeVisible();

        const start = page.getByRole("button", { name: "Start", exact: true });
        await start.click();
        const question = page.getByRole("dialog", {
          name: "You have unsaved settings"
        });
        await expect(question).toContainText("Number of Questions: 10 to 5");
        await expectDialogLayout(question);
        await expect(
          question.getByRole("button", { name: "Keep editing" })
        ).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(question).toBeHidden();
        await expect(start).toBeFocused();

        await start.click();
        await question.getByRole("button", { name: answer }).click();
        await expect(page.getByText(`Question 1 / ${questions}`)).toBeVisible();

        await page.getByRole("button", { name: "Leave" }).click();
      }
    );
  }
});
