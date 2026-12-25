import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { copyInviteLink } from "./utils/invite";
import { DESKTOP_1080 } from "./utils/viewport";
import { lockIn } from "./utils/round";
import { openSection } from "./utils/phone";

test.describe("Coop Knowledge", { tag: "@core" }, () => {
  test("renders score display, answer history bar, and score summary dots", async ({
    browser
  }) => {
    const contextHost = await browser.newContext(DESKTOP_1080);
    const contextGuest = await browser.newContext(DESKTOP_1080);

    const hostPage = await contextHost.newPage();
    const guestPage = await contextGuest.newPage();

    // Login
    await loginViaAPI(hostPage, 1);
    await loginViaAPI(guestPage, 2);

    // Create Coop Knowledge lobby
    await hostPage.click("text=Play Multiplayer!");
    await hostPage.click("text=Co-op - Knowledge");
    await openSection(hostPage, "Settings");
    await hostPage.fill('input[name="numQuestions"]', "3");
    await hostPage.fill('input[name="timePerQuestion"]', "5");
    await hostPage.check('input[name="community"]');
    await hostPage.click("button.save-settings-button");

    // Copy invite
    const invitePath = (await copyInviteLink(hostPage)).pathname;

    // Join
    await guestPage.goto(invitePath);
    await guestPage.waitForSelector(
      "text=Waiting for host to approve your request"
    );
    await hostPage.click("button.approve-join");

    // Start game
    await guestPage.click("button.ready-button");
    await hostPage.click("button.ready-button");
    await hostPage.click("button.start-button");

    await hostPage.waitForSelector(".question-display-container");
    await guestPage.waitForSelector(".question-display-container");

    // Simulate mixed answers
    await hostPage
      .locator('input[placeholder="Meme Name"]')
      .fill("Correct Answr")
      .then(() => hostPage.locator("button.confirm-button").click());
    await lockIn(hostPage);
    await guestPage
      .locator('input[placeholder="Meme Name"]')
      .fill("Correct Answer")
      .then(() => guestPage.locator("button.confirm-button").click());
    await lockIn(guestPage);

    // Check that correct answer revealed
    await expect(
      hostPage.getByRole("region", { name: "Correct answer" })
    ).toContainText("Correct Answer");
    await expect(
      guestPage.getByRole("region", { name: "Correct answer" })
    ).toContainText("Correct Answer");

    // A typo of the answer is tagged as close, the answer itself is not
    for (const page of [hostPage, guestPage]) {
      const rows = page
        .getByRole("list", { name: "Answers" })
        .getByRole("listitem");
      await expect(rows.filter({ hasText: "Correct Answr" })).toContainText(
        "≈ Close"
      );
      await expect(
        rows.filter({ hasText: "Correct Answer" })
      ).not.toContainText("Close");
    }

    // Check Correct Score
    let summaryHost = await hostPage
      .locator(".knowledge-score-display")
      .innerText();
    let summaryGuest = await guestPage
      .locator(".knowledge-score-display")
      .innerText();

    expect(summaryHost).toContain("Score:");
    expect(summaryGuest).toContain("Score:");

    let scoreMatchHost = summaryHost.match(/\+(\d+) \(Correct Score\)/);
    let scoreValueHost = parseInt(scoreMatchHost[1], 10);
    expect(scoreValueHost).toBeLessThan(101);
    expect(scoreValueHost).toBeGreaterThan(70);
    let scoreMatchGuest = summaryGuest.match(/\+(\d+) \(Correct Score\)/);
    let scoreValueGuest = parseInt(scoreMatchGuest[1], 10);
    expect(scoreValueGuest).toBeLessThan(101);
    expect(scoreValueGuest).toBeGreaterThan(70);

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
    await expect(
      guestPage.locator(".answer-history-bar .answer-history-item.red")
    ).toHaveCount(0);
    await expect(
      guestPage.locator(".answer-history-bar .answer-history-item.green")
    ).toHaveCount(1);
    await expect(
      guestPage.locator(".answer-history-bar .answer-history-item.grey")
    ).toHaveCount(0);

    // Check score summary dots
    await expect(hostPage.locator(".dot-green")).toHaveCount(1);
    await expect(hostPage.locator(".dot-red")).toHaveCount(1);
    await expect(hostPage.locator(".dot-grey")).toHaveCount(0);

    await contextHost.close();
    await contextGuest.close();
  });
});
