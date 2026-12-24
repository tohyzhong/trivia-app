import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { copyInviteLink } from "./utils/invite";
import { DESKTOP_1080 } from "./utils/viewport";
import { lockIn } from "./utils/round";
import dotenv from "dotenv";
import { openSection } from "./utils/phone";
dotenv.config();

// Host creates lobby
async function createLobby(hostPage) {
  await loginViaAPI(hostPage, 1);
  await hostPage.click("text=Play Multiplayer!");
  await hostPage.click("text=Versus - Classic");
  await openSection(hostPage, "Settings");
  await hostPage.fill('input[name="numQuestions"]', "3");
  await hostPage.fill('input[name="timePerQuestion"]', "5");
  await hostPage.uncheck('input[name="categories"][value="General"]');
  await hostPage.check('input[name="categories"][value="Testing"]');
  await hostPage.click("button.save-settings-button");

  return (await copyInviteLink(hostPage)).pathname;
}

// Guest joins lobby
async function joinLobby({ hostPage, guestPage }, invitePath) {
  await loginViaAPI(guestPage, 2);
  await guestPage.goto(invitePath);
  await guestPage.waitForSelector(
    "text=Waiting for host to approve your request"
  );
  await hostPage.click("button.approve-join");
}

async function readyAndStart({ hostPage, guestPage }, expectRefusal) {
  // Not enough ready players
  await expectRefusal(
    hostPage,
    { method: "POST", path: /^\/api\/lobby\/startlobby\//, status: 403 },
    () => hostPage.click("button.start-button")
  );
  await expect(
    hostPage.locator("text=At least 50% must be ready to start.")
  ).toBeVisible();

  // Check Powerup Quantity before start; the coin count's "coins" word is not a count.
  const allValuesHost = await hostPage
    .locator(".icon-value span:not(.currency-word)")
    .allInnerTexts();
  for (const value of allValuesHost) {
    expect(parseInt(value, 10)).toBeGreaterThanOrEqual(5);
  }
  const allValuesGuest = await guestPage
    .locator(".icon-value span:not(.currency-word)")
    .allInnerTexts();
  for (const value of allValuesGuest) {
    expect(parseInt(value, 10)).toBeGreaterThanOrEqual(5);
  }

  // Only the host is offered the Start button
  await guestPage.click("button.ready-button");
  await expect(guestPage.locator("button.start-button")).toHaveCount(0);

  // Host ready and start
  await hostPage.click("button.ready-button");
  await hostPage.click("button.start-button");
}

async function playDoublePointsRound({ hostPage, guestPage }) {
  // Use double points
  await guestPage.click(".powerup-double");
  // Answer correctly
  await hostPage.click("text=Correct Answer");
  await lockIn(hostPage);
  await guestPage.click("text=Correct Answer");
  await lockIn(guestPage);
}

async function playPowerupRound(
  { hostPage, guestPage },
  timeBefore,
  expectRefusal
) {
  // Use hint, freeze (Add Time): in versus it moves only the buyer's own cutoff
  await guestPage.click(".powerup-freeze");
  await guestPage.waitForTimeout(2000);
  const seconds = (text) => parseFloat(text.replace(/"/g, "").replace("s", ""));
  const guestTimer = await guestPage.locator(".numeric-timer").innerText();
  expect(seconds(guestTimer)).toBeGreaterThanOrEqual(seconds(timeBefore) + 2);
  const hostTimer = await hostPage.locator(".numeric-timer").innerText();
  expect(seconds(hostTimer)).toBeLessThan(seconds(timeBefore));

  await hostPage.click(".powerup-hint");
  await expect(hostPage.locator(".hint-wrong")).toHaveCount(2);
  await expect(guestPage.locator(".hint-wrong")).toHaveCount(0);

  // a second Add Time in the same round is refused
  await expectRefusal(
    guestPage,
    { method: "POST", path: /^\/api\/lobby\/use-powerup\//, status: 409 },
    () => guestPage.click(".powerup-freeze")
  );
  await expect(
    guestPage.locator("text=Powerup already used this round.")
  ).toBeVisible();

  await hostPage.click("text=Correct Answer");
  await lockIn(hostPage);
  await guestPage.click("text=Wrong Answer 1");
  await lockIn(guestPage);
}

// Auto Advance Round 1 Manual Advance Round 2
async function advanceRound({ hostPage, guestPage }, round) {
  if (round === 1) {
    await expect(hostPage.locator("button.advance-lobby-button")).toBeVisible();
    await hostPage.click("button.advance-lobby-button");
    await hostPage.waitForTimeout(10000);
  } else if (round === 2) {
    const summaryGuest = await guestPage.locator(".score-display").innerText();
    const scoreMatchGuest = summaryGuest.match(/\+(\d+) \(Correct Score\)/);
    const scoreValueGuest = parseInt(scoreMatchGuest[1], 10);
    expect(scoreValueGuest).toBeGreaterThan(140);
    await expect(hostPage.locator("button.advance-lobby-button")).toBeVisible();
    await hostPage.click("button.advance-lobby-button");
    await guestPage.click("button.advance-lobby-button");
  }
}

async function playRound(pages, round, expectRefusal) {
  const { hostPage, guestPage } = pages;
  await hostPage.waitForSelector(".question-display-container");
  await guestPage.waitForSelector(".question-display-container");

  await expect(
    hostPage.getByRole("button", { name: "Correct Answer" })
  ).not.toHaveClass(/correct/);
  await expect(
    guestPage.getByRole("button", { name: "Correct Answer" })
  ).not.toHaveClass(/correct/);

  const timeBefore = await hostPage.locator(".numeric-timer").innerText();

  if (round === 1) {
    // Wait out timer
    await hostPage.waitForTimeout(6000);
  }

  if (round === 2) {
    await playDoublePointsRound(pages);
  }

  if (round === 3) {
    await playPowerupRound(pages, timeBefore, expectRefusal);
  }

  // Verify correct answer display
  await expect(
    guestPage.getByRole("button", { name: "Correct Answer" })
  ).toHaveClass(/correct/);
  await expect(
    guestPage.getByRole("button", { name: "Correct Answer" })
  ).toHaveClass(/correct/);

  await advanceRound(pages, round);
}

async function expectFinalResults({ hostPage, guestPage }) {
  // Check Score Display
  const summaryHost = await hostPage.locator(".score-display").innerText();
  const summaryGuest = await guestPage.locator(".score-display").innerText();

  expect(summaryHost).toContain("Score:");
  expect(summaryGuest).toContain("Score:");
  expect(summaryHost).toMatch(/\+\d+ \(Correct Score\)/);
  expect(summaryHost).toMatch(/\+\d+ \(Streak Bonus\)/);

  // Check Host Streak Bonus
  const streakMatch = summaryHost.match(/\+(\d+) \(Streak Bonus\)/);
  const streakValue = parseInt(streakMatch[1], 10);
  expect(streakValue).toBe(10);

  // Check Score Value
  const scoreMatchHost = summaryHost.match(/\+(\d+) \(Correct Score\)/);
  const scoreValueHost = parseInt(scoreMatchHost[1], 10);
  expect(scoreValueHost).toBeLessThan(101);
  expect(scoreValueHost).toBeGreaterThan(70);

  // Check Score Summary Dot check: grey (no answer), green (correct), red (wrong)
  await expect(hostPage.locator(".dot-grey")).toHaveCount(2);
  await expect(hostPage.locator(".dot-green")).toHaveCount(3);
  await expect(hostPage.locator(".dot-red")).toHaveCount(1);
}

test.describe("Versus Classic Game Flow", { tag: "@core" }, () => {
  test("Full game flow with powerups, scores, score summary, answer history, and advancing lobby", async ({
    browser,
    expectRefusal
  }) => {
    const hostContext = await browser.newContext(DESKTOP_1080);
    const guestContext = await browser.newContext(DESKTOP_1080);

    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();
    const pages = { hostPage, guestPage };

    const invitePath = await createLobby(hostPage);
    await joinLobby(pages, invitePath);
    await readyAndStart(pages, expectRefusal);

    for (let round = 1; round <= 3; round++) {
      await playRound(pages, round, expectRefusal);
    }

    await expectFinalResults(pages);

    // Back to lobby
    await hostPage.click("button.advance-lobby-button");
    await guestPage.click("button.advance-lobby-button");
    await expect(
      hostPage.getByRole("table", { name: "Final standings" })
    ).toBeVisible();
    await hostPage.getByRole("button", { name: "Back to lobby" }).click();
    await expect(hostPage.locator(".game-lobby-settings")).toBeVisible();

    await hostContext.close();
    await guestContext.close();
  });
});
