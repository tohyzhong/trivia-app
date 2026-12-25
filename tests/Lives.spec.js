import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { copyInviteLink } from "./utils/invite";
import { lockIn, readyForNext } from "./utils/round";
import { isPhone, openSection, settle } from "./utils/phone";
import dotenv from "dotenv";
dotenv.config();

// The host opens a versus lobby, sets it to Last Meme Standing with one life and returns the invite
// path. The lobby is private, so that it never shows up in the lobby browser of another journey.
async function createLivesLobby(page, auditScreen) {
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
  await chooser.getByText("Last Meme Standing").click();
  await chooser.getByRole("button", { name: "Choose" }).click();
  await page.getByLabel("Lives (1 to 5):").fill("1");
  await auditScreen(page, "lives-settings");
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

test.describe("Last Meme Standing matches", () => {
  const match =
    "a lives match ends with the last player standing as its winner";
  test(match, async ({ browser, auditScreen }) => {
    // The fixture gives each context the project's viewport.
    const contexts = [await browser.newContext(), await browser.newContext()];
    const [hostPage, guestPage] = [
      await contexts[0].newPage(),
      await contexts[1].newPage()
    ];
    try {
      const invitePath = await createLivesLobby(hostPage, auditScreen);
      await loginViaAPI(guestPage, 2);
      await guestPage.goto(invitePath);
      await openSection(hostPage, "Players");
      await hostPage.click("button.approve-join");
      await openSection(guestPage, "Players");
      await guestPage.click("button.ready-button");
      await hostPage.click("button.ready-button");
      await hostPage.click("button.start-button");

      // The host is right and the guest wrong, so the guest loses the only life.
      await hostPage.click("text=Correct Answer");
      await lockIn(hostPage);
      await guestPage.click("text=Wrong Answer 1");
      await lockIn(guestPage);

      if (isPhone(hostPage)) {
        await hostPage.getByRole("button", { name: "Scores" }).click();
      }
      await expect(
        hostPage.getByRole("img", { name: "0 of 1 lives" })
      ).toBeVisible();
      await expect(
        hostPage.getByRole("img", { name: "1 of 1 lives" })
      ).toBeVisible();
      await settle(hostPage);
      await auditScreen(hostPage, "lives-scores");
      if (isPhone(hostPage)) {
        await hostPage.getByRole("button", { name: "Close scores" }).click();
      }
      await expect(
        guestPage.getByText("You are out. You can watch and chat.")
      ).toBeVisible();
      await auditScreen(guestPage, "lives-out");

      // Only the host is still in, so one Ready ends the match.
      await readyForNext(hostPage);
      const standings = hostPage.getByRole("table", {
        name: "Final standings"
      });
      await expect(standings.getByRole("rowheader")).toHaveCount(2);
      await expect(standings.locator(".results-place")).toHaveText(["1", "2"]);
      await settle(hostPage);
      await auditScreen(hostPage, "lives-results");
    } finally {
      // Best effort: a cleanup that fails must not hide why the test did.
      for (const page of [guestPage, hostPage]) {
        await leaveLobby(page).catch((error) => console.warn(error.message));
      }
      for (const context of contexts) await context.close();
    }
  });
});
