import { test, expect } from "./fixtures";
import { loginViaAPI, loginAdminViaAPI } from "./utils/login";
import { openMenu, openSection, settle } from "./utils/phone";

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
    await auditScreen(page, "admin-dashboard");
  });
});
