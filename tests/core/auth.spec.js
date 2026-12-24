import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { openMenu } from "../utils/phone";

test.describe("Sign in and out", () => {
  test(
    "a seeded account signs in with the form and signs out",
    {
      tag: "@core"
    },
    async ({ page }) => {
      await page.goto("/auth/login");
      await page.getByPlaceholder("Username").fill(process.env.USER1);
      await page.getByPlaceholder("Password").fill(process.env.PASSWORD1);
      await page.locator("form").getByRole("button", { name: "Login" }).click();

      await openMenu(page);
      await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
      await expect(
        page
          .getByRole("navigation")
          .getByRole("link", { name: process.env.USER1 })
      ).toBeVisible();

      await page.getByRole("button", { name: "Logout" }).click();

      await openMenu(page);
      await expect(page.getByRole("button", { name: "Login" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Logout" })).toHaveCount(0);
    }
  );

  test(
    "a signed-in account is sent from the sign-in pages to the home page",
    { tag: "@core" },
    async ({ page }) => {
      await loginViaAPI(page, 1);
      for (const path of [
        "/auth/login",
        "/auth/signup",
        "/auth/forgotpassword"
      ]) {
        await page.goto(path);
        await expect(page).toHaveURL(/:\d+\/$/);
      }
    }
  );
});
