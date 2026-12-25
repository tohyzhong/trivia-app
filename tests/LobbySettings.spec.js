import { test, expect } from "./fixtures";
import { loginViaAPI } from "./utils/login";
import { DESKTOP_1080 } from "./utils/viewport";
import dotenv from "dotenv";
import { openSection } from "./utils/phone";
dotenv.config();

test.describe("Lobby Settings Rendering", { tag: "@core" }, () => {
  test("Solo: no lobby visibility", async ({ browser }) => {
    const context = await browser.newContext(DESKTOP_1080);
    const page = await context.newPage();

    await loginViaAPI(page, 1);
    await page.click("text=Play Solo!");
    await page.click("text=Classic");

    await openSection(page, "Settings");
    await expect(page.locator("label:has-text('Categories:')")).toBeVisible();
    await expect(page.locator('input[name="publicVisible"]')).toHaveCount(0);
    const count = await page.locator('input[name="categories"]').count();
    expect(count).toBeGreaterThan(0);
    await context.close();
  });

  test("Coop Knowledge: Visibility and Community Toggle", async ({
    browser
  }) => {
    const context = await browser.newContext(DESKTOP_1080);
    const page = await context.newPage();

    await loginViaAPI(page, 1);
    await page.click("text=Play Multiplayer!");
    await page.click("text=Co-op - Knowledge");
    await openSection(page, "Settings");
    await expect(page.locator('input[name="publicVisible"]')).toBeVisible();
    await page.check('input[name="community"]');
    await context.close();
  });

  test("Versus Knowledge: Visibility and Community Toggle", async ({
    browser
  }) => {
    const context = await browser.newContext(DESKTOP_1080);
    const page = await context.newPage();

    await loginViaAPI(page, 1);
    await page.click("text=Play Multiplayer!");
    await page.click("text=Versus - Knowledge");
    await openSection(page, "Settings");
    await expect(page.locator('input[name="publicVisible"]')).toBeVisible();
    await page.check('input[name="community"]');
    await context.close();
  });

  test("Versus Classic: Visiblity and Categories", async ({ browser }) => {
    const context = await browser.newContext(DESKTOP_1080);
    const page = await context.newPage();

    await loginViaAPI(page, 1);
    await page.click("text=Play Multiplayer!");
    await page.click("text=Versus - Classic");
    await openSection(page, "Settings");
    await expect(page.locator('input[name="publicVisible"]')).toBeVisible();
    await expect(page.locator("label:has-text('Categories:')")).toBeVisible();
    const count = await page.locator('input[name="categories"]').count();
    expect(count).toBeGreaterThan(0);
    await context.close();
  });
});
