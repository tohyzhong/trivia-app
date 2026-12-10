import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";

const PAYMENT_REQUEST = /stripe\.com|\/api\/shop\/create-checkout-session/;

test.describe("Shop", () => {
  test(
    "the shop opens and lists its offers without any payment request",
    {
      tag: "@core"
    },
    async ({ page }) => {
      const paymentRequests = [];
      page.on("request", (request) => {
        if (PAYMENT_REQUEST.test(request.url()))
          paymentRequests.push(request.url());
      });

      await loginViaAPI(page, 1);
      // the shop opens from an icon-only button that has no accessible name
      await page.locator("button.plus-button").click();

      await expect(
        page.getByRole("heading", { name: "Currency Shop" })
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Top Up" })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Power-ups" })
      ).toBeVisible();
      expect(paymentRequests).toEqual([]);
    }
  );
});
