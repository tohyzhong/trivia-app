import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { openSection } from "./utils/phone";
import dotenv from "dotenv";
dotenv.config();

/** Takes the player out of the lobby from wherever the test left them. */
async function leaveLobby(page) {
  const cancel = page.getByRole("button", { name: "Cancel" });
  if (await cancel.isVisible()) await cancel.click();
  const leave = page.locator(".leave-button");
  // Waited for: a lobby still loading would otherwise be left behind.
  await expect(leave).toBeVisible();
  await leave.click();
  await expect(leave).toHaveCount(0);
}

// The test stack sets no judge, so the server does not offer the mode.
test("Meme 20 Questions is not listed while its judge is off", async ({
  page
}) => {
  await loginViaAPI(page, 1);
  await page.getByRole("button", { name: "Play Solo!" }).click();
  await page.getByRole("heading", { name: "Knowledge", exact: true }).click();
  try {
    await openSection(page, "Settings");
    await page.getByRole("button", { name: /^Scoring:/ }).click();
    const chooser = page.getByRole("dialog", { name: "Scoring" });
    await expect(chooser.getByText("Quick Draw")).toBeVisible();
    await expect(chooser.getByText("Meme 20 Questions")).toHaveCount(0);
  } finally {
    // Best effort: a cleanup that fails must not hide why the test did.
    await leaveLobby(page).catch((error) => console.warn(error.message));
  }
});
