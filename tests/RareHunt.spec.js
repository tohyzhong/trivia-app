import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { lockIn, readyForNext } from "./utils/round";
import { openSection, settle } from "./utils/phone";
import dotenv from "dotenv";
// The prompts the database is seeded with.
import prompts from "../backend/scripts/fixtures/prompts.json";
dotenv.config();

// The words and Rare Hunt points of each tier, as the reveal shows them.
const TIERS = {
  common: ["Common", 10],
  uncommon: ["Uncommon", 30],
  rare: ["Rare", 60],
  super_rare: ["Super rare", 100],
  krillion: ["One in a krillion", 200]
};

/** Types `text`, confirms it and locks it in. */
async function answerPrompt(page, text) {
  await page.getByRole("textbox", { name: "Your answer" }).fill(text);
  await page.getByRole("button", { name: "Confirm" }).click();
  await lockIn(page);
}

/** Answers the shown prompt from its own list and reads what the reveal says about it. */
async function answerFromTheList(page) {
  const shown = await page.locator(".crowd-prompt").innerText();
  const [{ name, tier }] = prompts.find((p) => p.question === shown).answers;
  const [word, points] = TIERS[tier];
  await answerPrompt(page, name);
  const row = page
    .getByRole("list", { name: "Answers" })
    .getByRole("listitem")
    .filter({ hasText: name });
  await expect(row).toContainText(word);
  await expect(row).toContainText(`+${points}`);
  await expect(row.getByText("You")).toBeVisible();
}

/** The player hosts a solo knowledge lobby set to Rare Hunt and starts it. */
async function startRareHunt(page) {
  await loginViaAPI(page, 1);
  await page.getByRole("button", { name: "Play Solo!" }).click();
  await page.getByRole("heading", { name: "Knowledge", exact: true }).click();
  await openSection(page, "Settings");
  await page.fill('input[name="numQuestions"]', "3");
  await page.getByRole("button", { name: /^Scoring:/ }).click();
  const chooser = page.getByRole("dialog", { name: "Scoring" });
  await chooser.getByText("Rare Hunt").click();
  await chooser.getByRole("button", { name: "Choose" }).click();
  await page.getByRole("button", { name: "Update Settings" }).click();
  await expect(page.getByText("Settings saved successfully.")).toBeVisible();
  await openSection(page, "Players");
  await page.click("button.ready-button");
  await page.click("button.start-button");
}

/** Takes the player out of the lobby from wherever a test left them. */
async function leaveLobby(page) {
  const results = page.getByRole("button", { name: "Back to lobby" });
  if (await results.isVisible()) await results.click();
  const leave = page.locator(".leave-button");
  if (await leave.isVisible()) {
    await leave.click();
    await expect(leave).toHaveCount(0);
  }
}

const journey =
  "a Rare Hunt match reveals each answer's tier and reaches results";
test(journey, { tag: "@core" }, async ({ page, auditScreen }) => {
  try {
    await startRareHunt(page);
    for (let prompt = 1; prompt <= 3; prompt++) {
      await expect(page.getByText(`Prompt ${prompt} / 3`)).toBeVisible();
      if (prompt === 1) {
        await settle(page);
        await auditScreen(page, "rarehunt-prompt");
      }
      // The first prompt gets a listed answer, the others one that is on no list.
      if (prompt === 1) {
        await answerFromTheList(page);
        await auditScreen(page, "rarehunt-reveal");
      } else {
        await answerPrompt(page, "Cat");
        await expect(page.getByText("Not on the list")).toBeVisible();
      }
      await readyForNext(page);
    }
    await expect(
      page.getByRole("button", { name: "Back to lobby" })
    ).toBeVisible();
  } finally {
    // Best effort: a cleanup that fails must not hide why the test did.
    await leaveLobby(page).catch((error) => console.warn(error.message));
  }
});
