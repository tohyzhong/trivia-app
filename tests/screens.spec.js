import { test, expect } from "./fixtures";
import { loginViaAPI, loginAdminViaAPI } from "./utils/login";
import { isPhone, openMenu, openSection, rectOf, settle } from "./utils/phone";

// settle in-flight requests, because one aborted by the next navigation logs a console error
const open = async (page, url) => {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
};

// nothing on the page is wider than the screen
const expectNoSidewaysScroll = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize().width
  );

// Three cards of one width, 24 apart, in a column of at most 1200; a phone stacks them and keeps
// each mode's one-line rule.
async function expectModeCards(page) {
  if (isPhone(page)) {
    await expect(page.locator(".mode-rule").first()).toBeVisible();
    return;
  }
  // a card under the pointer grows
  await page.mouse.move(0, 0);
  const cards = page.locator(".mode-card");
  await expect(cards).toHaveCount(3);
  for (const card of await cards.all()) {
    await expect(card).toHaveCSS("transform", "none");
  }
  const [first, second, third] = await Promise.all(
    (await cards.all()).map(rectOf)
  );
  expect([second.width, third.width].map(Math.round)).toEqual(
    Array(2).fill(Math.round(first.width))
  );
  expect(Math.round(second.left - first.right)).toBe(24);
  expect(Math.round(third.left - second.right)).toBe(24);
  expect(Math.round(third.right - first.left)).toBeLessThanOrEqual(1200);
}

const expectColumn = async (locator) =>
  expect((await rectOf(locator)).width).toBeLessThanOrEqual(1200);

// The contrast of an element's text against the first painted ground under it.
const contrastOf = (locator) =>
  locator.evaluate((element) => {
    const channels = (colour) => colour.match(/[\d.]+/g).map(Number);
    const luminance = (colour) => {
      const [r, g, b] = channels(colour).map((value) =>
        value / 255 <= 0.03928
          ? value / 255 / 12.92
          : ((value / 255 + 0.055) / 1.055) ** 2.4
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let ground = element;
    // an unpainted element lets its parent's ground through
    while (channels(getComputedStyle(ground).backgroundColor)[3] === 0) {
      ground = ground.parentElement;
    }
    const [light, dark] = [
      luminance(getComputedStyle(element).color),
      luminance(getComputedStyle(ground).backgroundColor)
    ].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  });

// Text of 16, a readable count, and each action of a cell as wide as the next.
async function expectQueueLayout(page) {
  await expectColumn(page.locator(".admin-approval-dashboard"));
  const grid = page.locator(".unapproved-questions-grid");
  expect(
    await contrastOf(grid.getByText(/ to review$/))
  ).toBeGreaterThanOrEqual(4.5);
  const row = grid.locator('.ag-row[row-index="0"]');
  await expect(row.locator(".ag-cell").first()).toHaveCSS("font-size", "16px");
  const actions = row.getByRole("button");
  await expect(actions.first()).toHaveCSS("font-size", "16px");
  const widths = await Promise.all((await actions.all()).map(rectOf));
  expect(new Set(widths.map(({ width }) => Math.round(width))).size).toBe(1);
  if (isPhone(page)) return;
  const cell = await rectOf(row.locator(".grid-cell-category"));
  const select = await rectOf(row.locator("select"));
  expect(select.left).toBeGreaterThanOrEqual(cell.left);
  expect(select.right).toBeLessThanOrEqual(cell.right);
}

test.describe("Screens: accessibility, spacing and content", () => {
  test(
    "player screens: home, play and mode select",
    { tag: "@core" },
    async ({ page, auditScreen }) => {
      await loginViaAPI(page, 1);

      await test.step("home", async () => {
        await open(page, "/");
        await expect(
          page.getByRole("heading", { name: "The Rizz Quiz", exact: true })
        ).toBeVisible();
        await auditScreen(page, "home");
      });

      await test.step("play", async () => {
        await open(page, "/play");
        await expect(
          page.getByRole("heading", { name: "Welcome to The Rizz Quiz" })
        ).toBeVisible();
        await expectNoSidewaysScroll(page);
        await auditScreen(page, "play");
      });

      await test.step("mode select", async () => {
        await page.getByRole("button", { name: "Play Multiplayer!" }).click();
        await expect(
          page.getByRole("heading", { name: "Versus - Classic" })
        ).toBeVisible();
        await auditScreen(page, "mode-select");
      });
    }
  );

  test(
    "player screens: shop and lobby browser",
    { tag: "@core" },
    async ({ page, auditScreen }) => {
      await loginViaAPI(page, 1);

      await test.step("shop", async () => {
        await open(page, "/play");
        // the shop opens from an icon-only button that has no accessible name
        await page.locator("button.plus-button").click();
        await expect(
          page.getByRole("heading", { name: "Currency Shop" })
        ).toBeVisible();
        await auditScreen(page, "shop");
      });

      await test.step("lobby browser", async () => {
        await open(page, "/play/lobbies");
        await expect(
          page.getByRole("heading", { name: "Multiplayer Lobby Browser" })
        ).toBeVisible();
        await auditScreen(page, "lobby-browser");
      });
    }
  );

  test(
    "player screens: leaderboard and account pages",
    { tag: "@core" },
    async ({ page, auditScreen }) => {
      await loginViaAPI(page, 1);

      await test.step("leaderboard", async () => {
        await open(page, "/leaderboard");
        await expect(
          page.getByRole("row", { name: /qaplayer1 \(You\)/ })
        ).toBeVisible();
        await auditScreen(page, "leaderboard");
      });

      await test.step("profile", async () => {
        await open(page, `/profile/${process.env.USER1}`);
        await expect(
          page.getByRole("heading", { name: `${process.env.USER1}'s Profile` })
        ).toBeVisible();
        await expect(page.getByText("Total Matches:")).toHaveCount(2);
        await auditScreen(page, "profile");
      });

      await test.step("match history", async () => {
        await open(page, `/profile/${process.env.USER1}/matchhistory`);
        await expect(
          page.getByRole("heading", { name: /Game History/ })
        ).toBeVisible();
        await expect(
          page.getByRole("heading", { name: "SOLO", exact: true }).first()
        ).toBeVisible();

        // other journeys add matches to the players' history, so the audited page is the
        // history of an account that never plays and its layout does not depend on run order
        await open(page, "/profile/qaplayer4/matchhistory");
        await expect(
          page.getByRole("heading", { name: /Game History/ })
        ).toBeVisible();
        await auditScreen(page, "match-history");
      });

      await test.step("settings", async () => {
        await open(page, "/settings");
        await expect(
          page.getByRole("heading", { name: "Profile Settings" })
        ).toBeVisible();
        await auditScreen(page, "settings");
      });
    }
  );

  test(
    "player screens: question submission",
    { tag: "@core" },
    async ({ page, auditScreen }) => {
      await loginViaAPI(page, 1);

      await test.step("question submission", async () => {
        await open(page, "/question-request");
        await expect(
          page.getByRole("heading", {
            name: "Select a Question Type to Submit"
          })
        ).toBeVisible();
        await auditScreen(page, "question-submission");
      });
    }
  );

  test(
    "solo lobby and quiz screens",
    { tag: "@core" },
    async ({ page, auditScreen }) => {
      await loginViaAPI(page, 1);
      await page.getByRole("button", { name: "Play Solo!" }).click();
      await page.getByRole("heading", { name: "Classic", exact: true }).click();

      await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
      await settle(page);
      await auditScreen(page, "waiting-lobby");

      await openSection(page, "Settings");
      await page.locator('input[name="timePerQuestion"]').fill("60");
      await page.getByRole("button", { name: "Update Settings" }).click();
      await expect(page.locator('input[name="timePerQuestion"]')).toHaveValue(
        "60"
      );
      await page.getByRole("button", { name: "Ready" }).click();
      await page.getByRole("button", { name: "Start" }).click();
      await expect(page.locator(".question-display-container")).toBeVisible();
      await settle(page);
      await auditScreen(page, "quiz");

      await page.getByRole("button", { name: "Leave" }).click();
      await expect(
        page.getByRole("button", { name: "Play Solo!" })
      ).toBeVisible();
    }
  );

  test("admin dashboard", { tag: "@core" }, async ({ page, auditScreen }) => {
    await loginAdminViaAPI(page);
    // the signed-in state is stored once the app has verified the token
    await openMenu(page);
    await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
    await open(page, "/question-request/admin-dashboard");
    await expect(
      page.getByText("Unapproved Community Questions")
    ).toBeVisible();
    await expectQueueLayout(page);
    await auditScreen(page, "admin-dashboard");
  });
});

test.describe("Screens: measured layout", () => {
  test("mode cards and content columns", { tag: "@core" }, async ({ page }) => {
    await loginViaAPI(page, 1);
    await open(page, "/play");
    await expectModeCards(page);

    await open(page, "/play/lobbies");
    await expectColumn(page.locator(".lobby-browser-container"));

    await open(page, "/leaderboard");
    await expectColumn(page.locator(".leaderboard-container"));
  });

  // The longest name a lobby may have: 30 characters.
  test(
    "lobby browser shows a long lobby name whole",
    { tag: "@core" },
    async ({ page, browser }) => {
      const name = "Thirty character lobby name ok";
      await loginViaAPI(page, 1);
      await page.getByRole("button", { name: "Play Multiplayer!" }).click();
      await page.getByRole("heading", { name: "Versus - Classic" }).click();
      await openSection(page, "Settings");
      await page.locator('input[name="name"]').fill(name);
      await page.locator('input[name="publicVisible"]').check();
      await page.getByRole("button", { name: "Update Settings" }).click();
      await expect(
        page.getByText("Settings saved successfully.")
      ).toBeVisible();

      const other = await (await browser.newContext()).newPage();
      await loginViaAPI(other, 2);
      await open(other, "/play/lobbies");
      const shown = other.getByText(name, { exact: true });
      await expect(shown).toBeVisible();
      const cell = await rectOf(
        other.locator(".ag-cell").filter({ has: shown })
      );
      const text = await rectOf(shown);
      expect(text.left).toBeGreaterThanOrEqual(cell.left);
      expect(text.right).toBeLessThanOrEqual(cell.right);
      expect(text.bottom).toBeLessThanOrEqual(cell.bottom);

      await page.getByRole("button", { name: "Leave" }).click();
    }
  );
});
