import { test, expect } from "../fixtures";
import { loginViaAPI, loginAdminViaAPI } from "../utils/login";
import { openMenu } from "../utils/phone";

test.describe("Question submission", () => {
  test(
    "a player's classic question is approved by the admin",
    { tag: "@core" },
    async ({ browser }, testInfo) => {
      const question = `Core journey question ${testInfo.project.name}`;

      const player = await (await browser.newContext()).newPage();
      await loginViaAPI(player, 1);
      await player.goto("/question-request/classic");
      await player.getByLabel("Question:").fill(question);
      // the four options carry no label
      const options = player.locator(".option-input-wrapper input");
      const texts = [
        "Correct Answer",
        "Wrong Answer 1",
        "Wrong Answer 2",
        "Wrong Answer 3"
      ];
      for (const [index, text] of texts.entries()) {
        await options.nth(index).fill(text);
      }
      await player.getByLabel("Correct Option (1-4):").fill("1");
      await player
        .getByLabel("Explanation:")
        .fill("Submitted by a core journey");
      await player.getByRole("button", { name: "Submit Question" }).click();
      await expect(player.getByText("Question submitted!")).toBeVisible();

      const admin = await (await browser.newContext()).newPage();
      await loginAdminViaAPI(admin);
      // the signed-in state is stored once the app has verified the token
      await openMenu(admin);
      await expect(admin.getByRole("button", { name: "Logout" })).toBeVisible();
      await admin.goto("/question-request/admin-dashboard");
      // the grid pages ten rows at a time and lists the newest request last
      await admin.getByRole("button", { name: "Last Page" }).click();
      const row = admin.getByRole("row", { name: new RegExp(question) });
      await expect(row).toBeVisible();
      // a submission carries no listed category, and a phone's queue has no dropdown to pick one,
      // so the category is chosen in the opened question
      await row.getByRole("gridcell", { name: new RegExp(question) }).click();
      const details = admin.locator(".question-details-request");
      await details.getByRole("button", { name: /Edit/ }).click();
      // joins the "Testing" pool that other specs draw from; its options and difficulty
      // match that pool's questions, so those specs can still answer it
      await details.getByRole("combobox").selectOption("Testing");
      await details.getByRole("button", { name: "Save" }).click();
      await expect(admin.getByText("Saved successfully!")).toBeVisible();
      const approve = row.getByRole("button", { name: "Approve" });
      // The grid rebuilds its row renderers after Save; wait for the rebuilt row before measuring.
      await expect(row).toBeVisible();
      await expect(approve).toBeVisible();
      // reachable as it stands: inside the screen's width, with the grid not scrolled sideways
      const box = await approve.boundingBox();
      const { width } = admin.viewportSize();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await approve.click();

      await expect(
        admin.getByText("Question approved successfully!")
      ).toBeVisible();
      await expect(row).toHaveCount(0);
    }
  );
});
