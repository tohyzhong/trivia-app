import { test, expect } from "../fixtures";
import { auditPage } from "../../scripts/ui-audit.mjs";
import { lockIn } from "../utils/round";
import {
  contrastOf,
  expectOneLine,
  isPhone,
  openMenu,
  openSection,
  rectOf,
  settle
} from "../utils/phone";

const QUESTIONS = 3;
const BANNER = "Guest — scores not saved.";

// A page fades in, and the audit leaves out what nobody can see yet.
const fadedIn = (page, content) =>
  expect(page.locator(`div:has(> ${content})`)).toHaveCSS("opacity", "1");

// The guest's shop button is full size inside its pill; the two header ways are 16 apart on a
// wide screen and one row of equal buttons in a phone's menu. Sign up lives only in the banner.
async function expectGuestControls(page, shop) {
  const button = await rectOf(shop);
  const pill = await rectOf(page.locator(".currency-bar.locked"));
  expect(Math.round(button.height)).toBe(isPhone(page) ? 44 : 40);
  expect(button.top).toBeGreaterThanOrEqual(pill.top);
  expect(button.bottom).toBeLessThanOrEqual(pill.bottom);
  expect(button.right).toBeLessThan(pill.right);

  await openMenu(page);
  await expect(
    page.getByRole("button", { name: "Sign Up", exact: true })
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Sign up", exact: true })
  ).toHaveAttribute("href", "/auth/signup");
  const ways = [];
  for (const name of ["Login", "Leave guest"]) {
    const way = page.getByRole("button", { name, exact: true });
    ways.push(await rectOf(way));
    expect(
      await way.evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBeLessThanOrEqual(0);
  }
  const login = page.getByRole("button", { name: "Login", exact: true });
  expect(await contrastOf(login)).toBeGreaterThanOrEqual(4.5);
  // --color-green, and --color-green-hover while held
  await expect(login).toHaveCSS("background-color", "rgb(8, 136, 62)");
  // held down, without the press that would leave the page
  await login.hover();
  await page.mouse.down();
  expect(await contrastOf(login)).toBeGreaterThanOrEqual(4.5);
  await expect(login).toHaveCSS("background-color", "rgb(6, 117, 52)");
  await page.mouse.move(0, 300);
  await page.mouse.up();
  expect(Math.round(ways[1].left - ways[0].right)).toBe(16);
  if (isPhone(page)) {
    const widths = ways.map(({ width }) => Math.round(width));
    expect(new Set(widths).size, `widths ${widths}`).toBe(1);
    await page.getByRole("button", { name: "Close menu" }).click();
  }
}

test.describe("Guest play", () => {
  test(
    "a visitor starts as a guest and plays a solo Classic match to the end",
    { tag: "@core" },
    async ({ page, checkA11y, auditScreen }) => {
      await page.goto("/auth/login");
      await expect(
        page.getByRole("button", { name: "Play as guest" })
      ).toBeVisible();
      await checkA11y(page);
      // The login page has no stored spacing count, so its new button alone must be clean.
      // The audit names an element by its first class: this is the form's own button.
      await fadedIn(page, ".login-page");
      const findings = await auditPage(page, "login");
      expect(
        findings.filter((f) =>
          f.selector.includes("form > button.action-button")
        )
      ).toEqual([]);

      await page.goto("/");
      const play = page.getByRole("button", { name: "Play as Guest" });
      await expect(play).toBeVisible();
      await page.waitForLoadState("networkidle");
      await fadedIn(page, ".home-container");
      // A guest's screens are held to the stored counts of the same pages.
      await auditScreen(page, "home");
      await play.click();

      await expect(page).toHaveURL(/\/play$/);
      // the game modes are read from their top, however far down the button was
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.getByText(BANNER, { exact: true })).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Play Solo!" })
      ).toBeVisible();
      await expect(
        page.getByText("Co-op and versus need an account.")
      ).toBeVisible();
      const shop = page.getByRole("button", {
        name: "Sign up to use the shop"
      });
      await expect(shop).toBeVisible();
      await expectGuestControls(page, shop);
      // joining by code takes an account
      await expect(
        page.getByRole("textbox", { name: "Join with code" })
      ).toHaveCount(0);
      await fadedIn(page, ".game-mainpage");
      await auditScreen(page, "play");

      await page.getByRole("button", { name: "Play Solo!" }).click();
      await page.getByRole("heading", { name: "Classic", exact: true }).click();

      await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
      await settle(page);
      await auditScreen(page, "waiting-lobby");
      await expect(page.getByTitle("Hint Boost")).toHaveCount(0);
      await expect(
        page.getByPlaceholder("Type your message here...")
      ).toHaveCount(0);

      await openSection(page, "Settings");
      await page.locator('input[name="numQuestions"]').fill(String(QUESTIONS));
      await page.getByLabel("General").uncheck();
      await page.getByLabel("Testing").check();
      await page.getByRole("button", { name: "Update Settings" }).click();
      await expect(
        page.getByText("Settings saved successfully.")
      ).toBeVisible();

      await openSection(page, "Players");
      await page.getByRole("button", { name: "Ready", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Ready", exact: true })
      ).toBeVisible();
      await page.getByRole("button", { name: "Start" }).click();

      await expect(page.locator(".question-display-container")).toBeVisible();
      await settle(page);
      await auditScreen(page, "quiz");

      for (let question = 1; question <= QUESTIONS; question++) {
        await expect(
          page.getByText(`Question ${question} / ${QUESTIONS}`)
        ).toBeVisible();
        const correct = page.getByRole("button", {
          name: "Correct Answer",
          exact: true
        });
        await correct.click();
        await lockIn(page);
        await expect(correct).toHaveClass(/correct/);
        await expect(
          page.getByRole("button", { name: "Report this question" })
        ).toHaveCount(0);
        // a generated name has a hyphen, where it must not break
        await expectOneLine(page.locator(".reveal-name"));
        await page
          .getByRole("button", {
            name: question === QUESTIONS ? /Results/ : /Next Question/
          })
          .click();
      }

      // the finished match shows its results before the lobby comes back
      await expect(
        page.getByRole("link", {
          name: "Sign up to keep your scores from now on",
          exact: true
        })
      ).toHaveAttribute("href", "/auth/signup");
      await expectOneLine(page.locator(".results-podium .results-name"));
      await page.getByRole("button", { name: "Back to lobby" }).click();
      await expect(
        page.getByRole("heading", { name: /Lobby Settings - Classic/ })
      ).toBeVisible();

      // Leaving ends the guest session: the next visitor on this device starts a new one.
      await openMenu(page);
      await page.getByRole("button", { name: "Leave guest" }).click();
      await expect(page).toHaveURL(/:\d+\/$/);
      await page.getByRole("button", { name: "Play as Guest" }).click();
      await expect(page).toHaveURL(/\/play$/);
    }
  );
});
