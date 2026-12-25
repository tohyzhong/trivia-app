import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { copyInviteLink } from "./utils/invite";
import { lockIn, readyForNext } from "./utils/round";
import { isPhone, openSection, settle } from "./utils/phone";
import dotenv from "dotenv";
dotenv.config();

const QUESTIONS = 3;

// The host opens a private versus lobby with teams on and returns the invite path.
async function createTeamsLobby(page) {
  await loginViaAPI(page, 1);
  await page.click("text=Play Multiplayer!");
  await page.click("text=Versus - Classic");
  await openSection(page, "Settings");
  await page.fill('input[name="numQuestions"]', String(QUESTIONS));
  await page.fill('input[name="timePerQuestion"]', "30");
  await page.uncheck('input[name="publicVisible"]');
  await page.uncheck('input[name="categories"][value="General"]');
  await page.check('input[name="categories"][value="Testing"]');
  await page.getByRole("switch", { name: "Teams" }).check();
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

async function join(page, hostPage, invitePath, player) {
  await loginViaAPI(page, player);
  await page.goto(invitePath);
  await openSection(hostPage, "Players");
  await hostPage.getByRole("button", { name: "Approve" }).click();
  await openSection(page, "Players");
}

// Runs `play` in a waiting lobby of `sizes` players a team and empties it afterwards, also after a
// failure. Pages come in team order: all of team A, then all of team B.
async function inTeamsLobby(browser, sizes, play) {
  const contexts = [];
  const pages = [];
  try {
    for (let i = 0; i < sizes[0] + sizes[1]; i++) {
      // The fixture gives each context the project's viewport.
      contexts.push(await browser.newContext());
      pages.push(await contexts[i].newPage());
    }
    const invitePath = await createTeamsLobby(pages[0]);
    for (let i = 1; i < pages.length; i++) {
      await join(pages[i], pages[0], invitePath, i + 1);
    }
    await openSection(pages[0], "Players");
    await play(pages.slice(0, sizes[0]), pages.slice(sizes[0]));
  } finally {
    // Best effort: a cleanup that fails must not hide why the test did.
    for (const page of [...pages].reverse()) {
      await leaveLobby(page).catch((error) => console.warn(error.message));
    }
    for (const context of contexts) await context.close();
  }
}

const choose = (page, team) =>
  page.getByRole("button", { name: `Join Team ${team}` }).click();

/** Team A picks the right answer and team B a wrong one, for every question. */
async function playMatch(teamA, teamB) {
  for (let question = 1; question <= QUESTIONS; question++) {
    for (const page of [...teamA, ...teamB]) {
      await expect(
        page.getByText(`Question ${question} / ${QUESTIONS}`)
      ).toBeVisible();
    }
    for (const page of teamA) await page.click("text=Correct Answer");
    for (const page of teamB) await page.click("text=Wrong Answer 1");
    for (const page of [...teamA, ...teamB]) await lockIn(page);
    for (const page of [...teamA, ...teamB]) await readyForNext(page);
  }
}

const chatTab = (page, name) =>
  page.getByRole("button", { name: new RegExp(`^${name}`) });

async function say(page, placeholder, line) {
  await page.getByPlaceholder(placeholder).fill(line);
  await page.getByRole("button", { name: "Send" }).click();
}

/** A team line reaches the writer's team and nobody else. */
async function sendTeamLine([writer, mate], rival, auditScreen) {
  const line = "I think it is the first one";
  const later = "Good luck, everyone";
  for (const page of [writer, mate, rival]) {
    if (isPhone(page)) {
      await page.getByRole("button", { name: /^Chat/ }).click();
    }
  }
  await chatTab(writer, "Team").click();
  await chatTab(mate, "Team").click();
  await say(writer, "Message your team only...", line);
  await expect(mate.getByText(line)).toBeVisible();
  await auditScreen(mate, "teams-chat");

  // A line to everyone sent after the team's: once the rival has it, a team line sent to them
  // would have arrived too.
  await chatTab(writer, "All").click();
  await say(writer, "Type your message here...", later);
  await expect(rival.getByText(later)).toBeVisible();
  await expect(rival.getByText(line)).toHaveCount(0);
  await chatTab(rival, "Team").click();
  await expect(rival.getByText(line)).toHaveCount(0);

  for (const page of [writer, mate, rival]) {
    if (isPhone(page)) {
      await page.getByRole("button", { name: "Close chat" }).click();
    }
  }
}

async function chooseTeams(teamA, teamB) {
  for (const page of teamA) await choose(page, "A");
  for (const page of teamB) await choose(page, "B");
}

/** Everyone readies and the host, first of team A, starts. */
async function startMatch(pages) {
  for (const page of pages) {
    await page.getByRole("button", { name: "Ready", exact: true }).click();
  }
  await pages[0].getByRole("button", { name: "Start" }).click();
}

/** Every player of the match reads the same winner on the results screen. */
async function expectTeamAResults(pages) {
  for (const page of pages) {
    await expect(
      page.getByText(/^Team A wins, average [\d.]+ to 0\.$/)
    ).toBeVisible();
  }
}

test.describe("Teams matches", () => {
  const twoEach =
    "a two against two match is chosen, chatted and won by a team";
  test(twoEach, async ({ browser, auditScreen }) => {
    await inTeamsLobby(browser, [2, 2], async (teamA, teamB) => {
      const [host] = teamA;
      const start = host.getByRole("button", { name: "Start" });
      await expect(host.getByText(/Can't start yet:/)).toBeVisible();
      await expect(start).toBeDisabled();
      await settle(host);
      await auditScreen(host, "teams-lobby-waiting");

      await chooseTeams(teamA, teamB);
      await expect(start).toBeEnabled();
      await settle(host);
      await auditScreen(host, "teams-lobby-chosen");
      await startMatch([...teamA, ...teamB]);

      await sendTeamLine(teamA, teamB[0], auditScreen);
      if (isPhone(host)) {
        await host.getByRole("button", { name: "Scores" }).click();
      }
      await expect(host.getByRole("group", { name: "Team A" })).toBeVisible();
      await expect(host.getByRole("group", { name: "Team B" })).toBeVisible();
      await auditScreen(host, "teams-scores");
      if (isPhone(host)) {
        await host.getByRole("button", { name: "Close scores" }).click();
      }

      await playMatch(teamA, teamB);
      await expectTeamAResults([...teamA, ...teamB]);
      await settle(host);
      await auditScreen(host, "teams-results");
    });
  });

  const uneven = "a three against two match is decided by the averages";
  test(uneven, async ({ browser }) => {
    test.setTimeout(150_000);
    await inTeamsLobby(browser, [3, 2], async (teamA, teamB) => {
      await chooseTeams(teamA, teamB);
      await startMatch([...teamA, ...teamB]);
      await playMatch(teamA, teamB);
      await expectTeamAResults([...teamA, ...teamB]);
    });
  });
});
