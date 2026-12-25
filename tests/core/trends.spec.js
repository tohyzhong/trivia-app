import { test, expect } from "../fixtures";
import { loginAdminViaAPI } from "../utils/login";
import { openMenu } from "../utils/phone";

// The seeded trending names. Both projects run on one seeded database and each uses its name up,
// so each has its own.
const NAMES = {
  "desktop-1080": "E2E Trend Desktop",
  "phone-390": "E2E Trend Phone"
};
// A square PNG drawn by the page. A picture already asked about is refused, so each project, and
// each retry, takes a side of its own.
async function pictureFor(page, { project, retry }) {
  const side = (project.name === "phone-390" ? 64 : 32) + retry;
  const data = await page.evaluate((length) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = length;
    canvas.getContext("2d").fillRect(0, 0, length, length);
    return canvas.toDataURL("image/png").split(",")[1];
  }, side);
  return {
    name: "meme.png",
    mimeType: "image/png",
    buffer: Buffer.from(data, "base64")
  };
}
const OWN = "This is my own picture or I have the right to use it";
const TAKEDOWN =
  "If a picture or question infringes your rights, tell us here and name the question; we remove it within 3 business days.";

test.describe("Trending names", () => {
  test(
    "a question written from a trending name is sent with its rights and approved",
    { tag: "@core" },
    async ({ browser, auditScreen, checkA11y }, testInfo) => {
      const name = NAMES[testInfo.project.name];
      const context = await browser.newContext();
      const admin = await context.newPage();
      await loginAdminViaAPI(admin);
      await openMenu(admin);
      await expect(admin.getByRole("button", { name: "Logout" })).toBeVisible();

      await admin.goto("/question-request/admin-dashboard");
      await admin.getByRole("tab", { name: "Trending" }).click();
      const trend = admin.getByRole("row").filter({ hasText: name });
      await expect(trend).toBeVisible();
      await expect(admin.getByText("Loading…")).toHaveCount(0);
      await auditScreen(admin, "admin-trending");

      await trend.getByRole("button", { name: "Write question" }).click();
      await expect(admin.getByLabel("Answer:")).toHaveValue(name);
      // A retry after an approval must not meet two questions with one answer.
      const answer = `${name} ${testInfo.retry}`;
      await admin.getByLabel("Answer:").fill(answer);
      await admin
        .getByLabel("Choose a picture file")
        .setInputFiles(await pictureFor(admin, testInfo));
      await expect(
        admin.getByRole("img", { name: "Preview of the chosen picture" })
      ).toBeVisible();
      const send = admin.getByRole("button", { name: "Submit Question" });
      await send.click();
      await expect(
        admin.getByText("Confirm that you have the right to use this picture.")
      ).toBeVisible();
      // an older screen: axe only, its stored spacing counts go by its own audit name
      await checkA11y(admin);

      await admin.getByLabel(OWN).check();
      await admin.getByLabel("Source link").fill("https://example.com/e2e");
      const sent = admin.waitForRequest(/\/requestknowledge$/);
      await send.click();
      // the queue names a knowledge question by its picture's path
      const picture = (await sent).postDataJSON().question;
      await expect(admin.getByText("Question submitted!")).toBeVisible();

      await admin.goto("/question-request/admin-dashboard");
      // the second pair of type buttons is the queue's; it lists the newest request last
      const queued = admin.waitForResponse(/fetch-knowledge/);
      await admin.getByRole("button", { name: "Knowledge" }).last().click();
      await queued;
      const count = admin.getByText(/^\d+ to review$/);
      await expect(count).toBeVisible();
      // the grid shows ten rows a page
      if (parseInt(await count.textContent(), 10) > 10) {
        const last = admin.getByRole("button", { name: "Last Page" });
        await expect(last).toBeEnabled();
        await last.click();
      }
      const waiting = admin.getByRole("row").filter({ hasText: picture });
      await waiting.getByRole("button", { name: "Approve" }).click();
      await expect(
        admin.getByText("Question approved successfully!")
      ).toBeVisible();

      // the approved question's panel names the source and who confirmed it
      await admin.getByRole("button", { name: "Knowledge" }).first().click();
      await admin.getByPlaceholder(/Search by Questions/).fill(answer);
      await admin.getByRole("listitem").filter({ hasText: answer }).click();
      const details = admin.getByRole("region", { name: "Question Details" });
      await expect(
        details.getByRole("link", { name: "https://example.com/e2e" })
      ).toHaveAttribute("rel", "noopener noreferrer");
      await expect(details).toContainText("Rights confirmed by: qaadmin1");
      await checkA11y(admin);

      await admin.goto("/contact");
      await expect(admin.getByText(TAKEDOWN)).toBeVisible();
      await auditScreen(admin, "contact");
      await context.close();
    }
  );
});
