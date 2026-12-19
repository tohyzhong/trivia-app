import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { isPhone, openMenu } from "../utils/phone";

const PAYMENT_REQUEST = /stripe\.com|\/api\/shop\/create-checkout-session/;

// The close button is in the viewport, a finger wide, and what a press at its middle hits.
async function expectCloseReachable(close, opener) {
  await expect(close).toBeInViewport({ ratio: 1 });
  const box = await close.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  const press = await close.evaluate((button) => {
    const at = button.getBoundingClientRect();
    const x = at.x + at.width / 2;
    const found = document.elementFromPoint(x, at.y + at.height / 2);
    // Named for the failure message: what was hit, and the control it belongs to.
    const describe = (element) =>
      element &&
      `<${element.tagName.toLowerCase()} class="${element.getAttribute("class") ?? ""}"> named "${element.getAttribute("aria-label") ?? element.textContent.trim().slice(0, 40)}"`;
    const control = found?.closest("a, button, [role]");
    return {
      hit: button.contains(found),
      found: `${describe(found)}, in ${describe(control)}`
    };
  });
  expect(
    press.hit,
    `opened by ${opener}, a press on the close button lands on ${press.found}`
  ).toBe(true);
}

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

  test(
    "the shop's close button stays in reach once scrolled to the end",
    { tag: "@core" },
    async ({ page }) => {
      await loginViaAPI(page, 1);
      const openers = {
        "the plus button": () => page.locator("button.plus-button").click()
      };
      // a phone also opens the shop from the menu
      if (isPhone(page)) {
        openers["the menu's coins"] = async () => {
          await openMenu(page);
          await page.getByRole("button", { name: /open the shop/ }).click();
        };
      }
      const title = page.getByRole("heading", { name: "Currency Shop" });
      const close = page.getByRole("button", { name: "Close shop" });

      for (const [opener, openShop] of Object.entries(openers)) {
        await openShop();
        await expect(title).toBeVisible();
        await expectCloseReachable(close, opener);
        await page
          .locator(".shop-window")
          .evaluate((shop) => (shop.scrollTop = shop.scrollHeight));
        // checked before the click, which would scroll the button into view by itself
        await expectCloseReachable(close, opener);
        await close.click();
        await expect(title).toBeHidden();
      }
    }
  );
});
