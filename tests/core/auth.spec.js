import { test, expect } from "../fixtures";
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
});
