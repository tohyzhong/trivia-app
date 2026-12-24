import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { copyInviteLink } from "./utils/invite";
import { DESKTOP_1080 } from "./utils/viewport";
import { lockIn } from "./utils/round";
import dotenv from "dotenv";
import { openSection } from "./utils/phone";
dotenv.config();

// Host creates Coop Classic lobby
async function createLobby(hostPage) {
  await hostPage.click("text=Play Multiplayer!");
  await hostPage.click("text=Co-op - Classic");
  await openSection(hostPage, "Settings");
  await hostPage.fill('input[name="numQuestions"]', "3");
  await hostPage.fill('input[name="timePerQuestion"]', "5");
  await hostPage.uncheck('input[name="categories"][value="General"]');
  await hostPage.check('input[name="categories"][value="Testing"]');
  await hostPage.click("button.save-settings-button");

  return (await copyInviteLink(hostPage)).pathname;
}

async function joinAndStart({ hostPage, guestPage, guest2Page }, invitePath) {
  // Guest joins lobby
  await guestPage.goto(invitePath);
  await guestPage.waitForSelector(
    "text=Waiting for host to approve your request"
  );
  await hostPage.click("button.approve-join");
  await guest2Page.goto(invitePath);
  await guest2Page.waitForSelector(
    "text=Waiting for host to approve your request"
  );
  await hostPage.click("button.approve-join");

  // Ready up and start
  await guestPage.click("button.ready-button");
  await hostPage.click("button.ready-button");
  await hostPage.click("button.start-button");
  await hostPage.waitForSelector(".question-display-container");
  await guestPage.waitForSelector(".question-display-container");
  await guest2Page.waitForSelector(".question-display-container");
}

async function playTimedOutRound({ hostPage, guestPage, guest2Page }) {
  // Round 1
  // 2 Correct 1 Missing
  await hostPage.getByText("Correct Answer").click();
  await lockIn(hostPage);
  await guestPage.getByText("Correct Answer").click();
  await lockIn(guestPage);
  // the third player never locks in: the server closes the round when the time is up
  await guest2Page.waitForTimeout(6000);

  // Check Correct Score and Answer History
  const summaryHost = await hostPage.locator(".score-display").innerText();
  const summaryGuest = await guestPage.locator(".score-display").innerText();
  const summaryGuest2 = await guest2Page.locator(".score-display").innerText();

  expect(summaryHost).toContain("Score:");
  expect(summaryGuest).toContain("Score:");
  expect(summaryGuest2).toContain("Score:");

  const scoreMatchHost = summaryHost.match(/\+(\d+) \(Correct Score\)/);
  const scoreValueHost = parseInt(scoreMatchHost[1], 10);
  expect(scoreValueHost).toBeLessThan(80);
  expect(scoreValueHost).toBeGreaterThan(39);
  const scoreMatchGuest = summaryGuest.match(/\+(\d+) \(Correct Score\)/);
  const scoreValueGuest = parseInt(scoreMatchGuest[1], 10);
  expect(scoreValueGuest).toBeLessThan(80);
  expect(scoreValueGuest).toBeGreaterThan(39);
  const scoreMatchGuest2 = summaryGuest2.match(/\+(\d+) \(Correct Score\)/);
  const scoreValueGuest2 = parseInt(scoreMatchGuest2[1], 10);
  expect(scoreValueGuest2).toBeLessThan(80);
  expect(scoreValueGuest2).toBeGreaterThan(39);

  // Check Correct Score Summary
  await expect(hostPage.locator(".dot-grey")).toHaveCount(1);
  await expect(hostPage.locator(".dot-green")).toHaveCount(2);
  await expect(hostPage.locator(".dot-red")).toHaveCount(0);

  // Check Answer History Bar
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.red")
  ).toHaveCount(0);
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.green")
  ).toHaveCount(1);
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.grey")
  ).toHaveCount(0);
}

async function nextQuestion({ hostPage, guestPage, guest2Page }) {
  // Next Question
  await hostPage.click("button.advance-lobby-button");
  await guestPage.click("button.advance-lobby-button");
  await guest2Page.click("button.advance-lobby-button");
  await expect(
    hostPage.getByRole("button", { name: "Correct Answer" })
  ).not.toHaveClass(/correct/);
  await expect(
    guestPage.getByRole("button", { name: "Correct Answer" })
  ).not.toHaveClass(/correct/);
  await expect(
    guest2Page.getByRole("button", { name: "Correct Answer" })
  ).not.toHaveClass(/correct/);
}

async function playDoublePointsRound(
  { hostPage, guestPage, guest2Page },
  expectRefusal
) {
  // Round 2
  // The host's use must land first, or the guest's could win the race and succeed.
  const [hostResponse] = await Promise.all([
    hostPage.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        /\/api\/lobby\/use-powerup\//.test(res.url())
    ),
    hostPage.locator(".powerup-double").click()
  ]);
  expect(hostResponse.status()).toBe(200);
  await expectRefusal(
    guestPage,
    { method: "POST", path: /^\/api\/lobby\/use-powerup\//, status: 409 },
    () => guestPage.locator(".powerup-double").click()
  );
  await expect(
    guestPage.locator("text=One of your teammates already used this powerup.")
  ).toBeVisible();
  await guestPage.getByText("Correct Answer").click();
  await lockIn(guestPage);
  await guest2Page.getByText("Correct Answer").click();
  await lockIn(guest2Page);
  await hostPage.getByText("Correct Answer").click();
  await lockIn(hostPage);
}

async function expectDoublePointsResults({ hostPage, guestPage, guest2Page }) {
  // Check Correct Score Summary
  await expect(hostPage.locator(".dot-grey")).toHaveCount(1);
  await expect(hostPage.locator(".dot-green")).toHaveCount(5);
  await expect(hostPage.locator(".dot-red")).toHaveCount(0);

  // Check Answer History Bar
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.red")
  ).toHaveCount(0);
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.green")
  ).toHaveCount(2);
  await expect(
    guestPage.locator(".answer-history-bar .answer-history-item.green")
  ).toHaveCount(2);
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.grey")
  ).toHaveCount(0);

  // Check Correct Score
  const summaryHost = await hostPage.locator(".score-display").innerText();
  const summaryGuest = await guestPage.locator(".score-display").innerText();
  const summaryGuest2 = await guest2Page.locator(".score-display").innerText();

  expect(summaryHost).toContain("Score:");
  expect(summaryGuest).toContain("Score:");
  expect(summaryGuest2).toContain("Score:");

  const scoreMatchHost = summaryHost.match(/(\d+) \(\+(\d+) \(Correct Score\)/);
  const scoreValueHost = parseInt(scoreMatchHost[0], 10);
  expect(scoreValueHost).toBeLessThan(311);
  expect(scoreValueHost).toBeGreaterThan(220);
  const scoreMatchGuest = summaryGuest.match(
    /(\d+) \(\+(\d+) \(Correct Score\)/
  );
  const scoreValueGuest = parseInt(scoreMatchGuest[0], 10);
  expect(scoreValueGuest).toBeLessThan(311);
  expect(scoreValueGuest).toBeGreaterThan(220);
  const scoreMatchGuest2 = summaryGuest2.match(
    /(\d+) \(\+(\d+) \(Correct Score\)/
  );
  const scoreValueGuest2 = parseInt(scoreMatchGuest2[0], 10);
  expect(scoreValueGuest2).toBeLessThan(311);
  expect(scoreValueGuest2).toBeGreaterThan(220);
}

async function playDrawRound({ hostPage, guestPage, guest2Page }) {
  // Round 3
  // 3-Way Draw that includes the right answer: the team is right
  await guestPage.getByText("Correct Answer").click();
  await lockIn(guestPage);
  await guest2Page.getByText("Wrong Answer 1").click();
  await lockIn(guest2Page);
  await hostPage.getByText("Wrong Answer 2").click();
  await lockIn(hostPage);
}

async function expectDrawResults({ hostPage, guestPage, guest2Page }) {
  // Check Correct Score Summary
  await expect(hostPage.locator(".dot-grey")).toHaveCount(1);
  await expect(hostPage.locator(".dot-green")).toHaveCount(6);
  await expect(hostPage.locator(".dot-red")).toHaveCount(2);

  // Check Answer History Bar
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.red")
  ).toHaveCount(0);
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.green")
  ).toHaveCount(3);
  await expect(
    hostPage.locator(".answer-history-bar .answer-history-item.grey")
  ).toHaveCount(0);
  await expect(hostPage.locator(".player-stat-row .player-score")).toHaveCount(
    0
  );

  // Check Correct Score
  const summaryHost = await hostPage.locator(".score-display").innerText();
  const summaryGuest = await guestPage.locator(".score-display").innerText();
  const summaryGuest2 = await guest2Page.locator(".score-display").innerText();

  expect(summaryHost).toContain("Score:");
  expect(summaryGuest).toContain("Score:");
  expect(summaryGuest2).toContain("Score:");

  const scoreMatchHost = summaryHost.match(/\+(\d+) \(Correct Score\)/);
  const scoreValueHost = parseInt(scoreMatchHost[1], 10);
  expect(scoreValueHost).toBeGreaterThanOrEqual(40);
  const scoreMatchGuest = summaryGuest.match(/\+(\d+) \(Correct Score\)/);
  const scoreValueGuest = parseInt(scoreMatchGuest[1], 10);
  expect(scoreValueGuest).toBeGreaterThanOrEqual(40);
  const scoreMatchGuest2 = summaryGuest2.match(/\+(\d+) \(Correct Score\)/);
  const scoreValueGuest2 = parseInt(scoreMatchGuest2[1], 10);
  expect(scoreValueGuest2).toBeGreaterThanOrEqual(40);
}

test.describe("Coop Classic", { tag: "@core" }, () => {
  test("renders score display, answer history, and double points powerup", async ({
    browser,
    expectRefusal
  }) => {
    const contextHost = await browser.newContext(DESKTOP_1080);
    const contextGuest = await browser.newContext(DESKTOP_1080);
    const contextGuest2 = await browser.newContext(DESKTOP_1080);

    const hostPage = await contextHost.newPage();
    const guestPage = await contextGuest.newPage();
    const guest2Page = await contextGuest2.newPage();
    const pages = { hostPage, guestPage, guest2Page };

    // Login
    await loginViaAPI(hostPage, 1);
    await loginViaAPI(guestPage, 2);
    await loginViaAPI(guest2Page, 3);

    const invitePath = await createLobby(hostPage);
    await joinAndStart(pages, invitePath);

    await playTimedOutRound(pages);
    await nextQuestion(pages);

    await playDoublePointsRound(pages, expectRefusal);
    await expectDoublePointsResults(pages);
    await nextQuestion(pages);

    await playDrawRound(pages);
    await expectDrawResults(pages);

    await contextHost.close();
    await contextGuest.close();
    await contextGuest2.close();
  });
});
