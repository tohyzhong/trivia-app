import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { isPhone, openSection, rectOf } from "../utils/phone";

// --color-outline: at least 3 to 1 on the panel and on the dialog.
const OUTLINE = "rgb(138, 151, 166)";

/** Three buttons of one width, the list on the text's edge, and a boundary that shows. */
async function expectDialogLayout(dialog) {
  const widths = [];
  for (const name of ["Save and start", "Undo and start", "Keep editing"]) {
    const { width } = await rectOf(dialog.getByRole("button", { name }));
    widths.push(Math.round(width));
  }
  expect(new Set(widths).size, `widths ${widths}`).toBe(1);
  await expect(dialog.getByRole("button", { name: "Keep editing" })).toHaveCSS(
    "border-top-color",
    OUTLINE
  );
  // the bullets sit on the heading's edge: an item starts there, and its words after the bullet
  const edge = (await rectOf(dialog.getByRole("heading"))).x;
  const item = dialog.getByRole("listitem").first();
  expect((await rectOf(item)).x).toBe(edge);
  const words = await item.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect().x;
  });
  expect(words).toBeGreaterThan(edge);
}

test.describe("The scoring rules in a lobby", () => {
  test(
    "open from a button, scroll and close by keyboard",
    { tag: "@core" },
    async ({ page, checkA11y }) => {
      await loginViaAPI(page, 1);
      await page.getByRole("button", { name: "Play Solo!" }).click();
      await page.getByRole("heading", { name: "Classic", exact: true }).click();
      await openSection(page, "Settings");
      await expect(
        page.getByRole("heading", {
          name: "Lobby Settings - Classic",
          exact: true
        })
      ).toBeVisible();

      const opener = page.getByRole("button", { name: "Scoring rules" });
      const size = await rectOf(opener);
      const least = isPhone(page) ? 44 : 40;
      expect([size.width, size.height]).toEqual([least, least]);
      await opener.focus();
      await page.keyboard.press("Enter");
      const rules = page.getByRole("dialog", { name: "Scoring rules" });
      await expect(rules).toBeVisible();
      await expect(rules.locator(".popup-content")).toBeFocused();
      await checkA11y(page);
      await page.keyboard.press("Escape");
      await expect(rules).toBeHidden();
      await expect(opener).toBeFocused();
      await expect(opener).toHaveCSS("outline-style", "solid");

      await page.getByRole("button", { name: "Leave" }).click();
    }
  );
});

test.describe("Start with settings that are not saved", () => {
  // A new lobby holds 10 questions; the host types 5 and presses Start without saving.
  for (const [answer, questions] of [
    ["Save and start", 5],
    ["Undo and start", 10]
  ]) {
    test(
      `"${answer}" plays a match of ${questions} questions`,
      { tag: "@core" },
      async ({ page }) => {
        await loginViaAPI(page, 1);
        await page.getByRole("button", { name: "Play Solo!" }).click();
        await page
          .getByRole("heading", { name: "Classic", exact: true })
          .click();

        await openSection(page, "Settings");
        const field = page.locator('input[name="numQuestions"]');
        // Focus first, so any scrolling is done before the field's place is taken.
        await field.focus();
        const place = await field.boundingBox();
        await field.fill("5");
        // The notice must not move the form under the host's pointer.
        await expect(page.getByText("Unsaved changes")).toBeVisible();
        expect(await field.boundingBox()).toEqual(place);
        await expect(
          page.getByRole("button", { name: "Undo Changes" })
        ).toHaveCSS("border-top-color", OUTLINE);
        await openSection(page, "Players");
        await page.getByRole("button", { name: "Ready", exact: true }).click();
        await expect(
          page.getByRole("heading", { name: "Ready", exact: true })
        ).toBeVisible();

        const start = page.getByRole("button", { name: "Start", exact: true });
        await start.click();
        const question = page.getByRole("dialog", {
          name: "You have unsaved settings"
        });
        await expect(question).toContainText("Number of Questions: 10 to 5");
        await expectDialogLayout(question);
        await expect(
          question.getByRole("button", { name: "Keep editing" })
        ).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(question).toBeHidden();
        await expect(start).toBeFocused();

        await start.click();
        await question.getByRole("button", { name: answer }).click();
        await expect(page.getByText(`Question 1 / ${questions}`)).toBeVisible();

        await page.getByRole("button", { name: "Leave" }).click();
      }
    );
  }
});
