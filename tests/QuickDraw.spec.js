import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { copyInviteLink } from "./utils/invite";
import { lockIn, readyForNext } from "./utils/round";
import { isPhone, openSection, settle } from "./utils/phone";
import dotenv from "dotenv";
dotenv.config();

// The host opens a versus lobby, sets it to Quick Draw and returns the invite path. The lobby is
// private, so that it never shows up in the lobby browser of another journey.
async function createQuickDrawLobby(page, auditScreen) {
  await loginViaAPI(page, 1);
  await page.click("text=Play Multiplayer!");
  await page.click("text=Versus - Classic");
  await openSection(page, "Settings");
  await page.fill('input[name="numQuestions"]', "3");
  await page.fill('input[name="timePerQuestion"]', "30");
  await page.uncheck('input[name="publicVisible"]');
  await page.uncheck('input[name="categories"][value="General"]');
  await page.check('input[name="categories"][value="Testing"]');

  await page.getByRole("button", { name: /^Scoring:/ }).click();
  const chooser = page.getByRole("dialog", { name: "Scoring" });
  await chooser.getByText("Quick Draw").click();
  await auditScreen(page, "quickdraw-scoring");
  await chooser.getByRole("button", { name: "Choose" }).click();
  await page.getByRole("button", { name: "Update Settings" }).click();
  await expect(page.getByText("Settings saved successfully.")).toBeVisible();

  return (await copyInviteLink(page)).pathname;
}

/** Takes a player out of the lobby from wherever a test left them. */
async function leaveLobby(page) {
  const results = page.getByRole("button", { name: "Back to lobby" });
  if (await results.isVisible()) await results.click();
  const leave = page.locator(".leave-button");
  if (await leave.isVisible()) {
    await leave.click();
    await expect(leave).toHaveCount(0);
  }
}

// Runs `play` in a started two-player match and empties the lobby afterwards, also after a failure.
async function inQuickDrawMatch({ browser, auditScreen }, play) {
  // The fixture gives each context the project's viewport.
  const contexts = [await browser.newContext(), await browser.newContext()];
  const [hostPage, guestPage] = [
    await contexts[0].newPage(),
    await contexts[1].newPage()
  ];
  try {
    const invitePath = await createQuickDrawLobby(hostPage, auditScreen);
    await loginViaAPI(guestPage, 2);
    await guestPage.goto(invitePath);
    await openSection(hostPage, "Players");
    await hostPage.click("button.approve-join");
    await openSection(guestPage, "Players");
    await guestPage.click("button.ready-button");
    await hostPage.click("button.ready-button");
    await hostPage.click("button.start-button");

    await play(hostPage, guestPage);
  } finally {
    // Best effort: a cleanup that fails must not hide why the test did.
    for (const page of [guestPage, hostPage]) {
      await leaveLobby(page).catch((error) => console.warn(error.message));
    }
    for (const context of contexts) await context.close();
  }
}

/** Both players answer the open question correctly and lock in. */
async function answerCorrectly(pages) {
  for (const page of pages) {
    await page.click("text=Correct Answer");
    await lockIn(page);
  }
}

test.describe("Quick Draw matches", () => {
  const round = "a Quick Draw round shows its reading time and who was fastest";
  test(round, { tag: "@core" }, async ({ browser, auditScreen }) => {
    await inQuickDrawMatch(
      { browser, auditScreen },
      async (hostPage, guestPage) => {
        for (const page of [hostPage, guestPage]) {
          await expect(
            page.getByText(
              /^Reading time: \d s\. Speed points start after it\.$/
            )
          ).toBeVisible();
          await expect(
            page.getByText("Quick Draw", { exact: true })
          ).toBeVisible();
        }
        await settle(hostPage);
        await auditScreen(hostPage, "quickdraw-question");

        await answerCorrectly([hostPage, guestPage]);

        // Both may answer in the same millisecond and share first place.
        const places = hostPage.locator(".reveal-panel .place-badge");
        await expect(places).toHaveCount(2);
        await expect(places.first()).toHaveText("1st");
        await auditScreen(hostPage, "quickdraw-reveal");
        if (isPhone(hostPage)) {
          await hostPage.getByRole("button", { name: "Scores" }).click();
        }
        await expect(
          hostPage.locator(".player-stat-row .place-badge").first()
        ).toHaveText("1st");
        await auditScreen(hostPage, "quickdraw-scores");
        if (isPhone(hostPage)) {
          await hostPage.getByRole("button", { name: "Close scores" }).click();
        }
      }
    );
  });

  const match = "a Quick Draw match runs to its results";
  test(match, async ({ browser, auditScreen }) => {
    await inQuickDrawMatch(
      { browser, auditScreen },
      async (hostPage, guestPage) => {
        const pages = [hostPage, guestPage];
        for (let question = 1; question <= 3; question++) {
          for (const page of pages) {
            await expect(
              page.getByText(`Question ${question} / 3`)
            ).toBeVisible();
          }
          await answerCorrectly(pages);
          for (const page of pages) await readyForNext(page);
        }
        await expect(
          hostPage
            .getByRole("table", { name: "Final standings" })
            .getByRole("rowheader")
        ).toHaveCount(2);
        await settle(hostPage);
        await auditScreen(hostPage, "quickdraw-results");
      }
    );
  });
});
