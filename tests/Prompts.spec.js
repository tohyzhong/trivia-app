import { test, expect } from "./fixtures";
import { loginViaAPI, loginAdminViaAPI } from "./utils/login";
import { lockIn } from "./utils/round";
import { isPhone, openMenu, openSection } from "./utils/phone";

/** The player hosts a solo Rare Hunt match, types `text` for its first prompt and leaves. */
async function typeUnlisted(page, userIndex, text) {
  await loginViaAPI(page, userIndex);
  await page.getByRole("button", { name: "Play Solo!" }).click();
  await page.getByRole("heading", { name: "Knowledge", exact: true }).click();
  await openSection(page, "Settings");
  await page.fill('input[name="numQuestions"]', "3");
  await page.getByRole("button", { name: /^Scoring:/ }).click();
  const chooser = page.getByRole("dialog", { name: "Scoring" });
  await chooser.getByText("Rare Hunt").click();
  await chooser.getByRole("button", { name: "Choose" }).click();
  await page.getByRole("button", { name: "Update Settings" }).click();
  await expect(page.getByText("Settings saved successfully.")).toBeVisible();
  await openSection(page, "Players");
  await page.click("button.ready-button");
  await page.click("button.start-button");

  const asked = await page.locator(".crowd-prompt").innerText();
  await page.getByRole("textbox", { name: "Your answer" }).fill(text);
  await page.getByRole("button", { name: "Confirm" }).click();
  await lockIn(page);
  await expect(page.getByText("Not on the list")).toBeVisible();
  await page.locator(".leave-button").click();
  return asked;
}

/** The name field of answer `n`, opened first on a phone, which shows one answer at a time. */
async function nameField(page, n) {
  const field = page.getByRole("textbox", { name: `Name of answer ${n}` });
  if (isPhone(page) && !(await field.isVisible())) {
    const rows = page.getByRole("list", { name: "Answers" });
    await rows
      .getByRole("listitem")
      .nth(n - 1)
      .getByRole("button")
      .click();
  }
  return field;
}

const journey =
  "staff take a player's answer into a prompt, then write and delete one";
test(
  journey,
  { tag: "@core" },
  async ({ page, browser, auditScreen }, testInfo) => {
    // An account counts once for a prompt, so each project's run types with its own.
    const typed = `Journey cat ${testInfo.project.name}`;
    const context = await browser.newContext();
    const asked = await typeUnlisted(
      await context.newPage(),
      testInfo.project.name === "phone-390" ? 3 : 2,
      typed
    );
    await context.close();

    await loginAdminViaAPI(page);
    await openMenu(page);
    await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
    await page.goto("/question-request/admin-dashboard");
    await page.getByRole("link", { name: "Prompts" }).click();
    await expect(
      page.getByRole("heading", { name: "Prompts", exact: true })
    ).toBeVisible();
    await page.getByRole("textbox", { name: "Search prompts" }).fill(asked);
    const found = page.getByRole("button").filter({ hasText: asked });
    await expect(found).toHaveCount(1);
    await auditScreen(page, "prompts-list");

    await test.step("add the suggestion", async () => {
      await found.click();
      await page.getByRole("button", { name: /^Suggestions/ }).click();
      const row = page.getByRole("listitem", { name: typed });
      await expect(row).toBeVisible();
      await auditScreen(page, "prompt-suggestions");
      await row.getByRole("combobox", { name: "Tier" }).selectOption("rare");
      await row.getByRole("button", { name: "Add" }).click();
      await expect(page.getByText("Answer added.")).toBeVisible();
      await expect(row).toHaveCount(0);

      await page.getByRole("button", { name: "Editor" }).click();
      const count = await page
        .getByRole("list", { name: "Answers" })
        .getByRole("listitem")
        .count();
      await expect(await nameField(page, count)).toHaveValue(typed);
      // The answer took the tier the queue chose.
      await expect(
        page.getByRole("combobox", { name: `Tier of answer ${count}` })
      ).toHaveValue("rare");
      await auditScreen(page, "prompt-editor");
    });

    await test.step("write a prompt and delete it", async () => {
      if (isPhone(page)) {
        await page.getByRole("button", { name: "◂ Back" }).click();
      }
      await page.getByRole("button", { name: "New prompt" }).click();
      const question = `Name a meme (${testInfo.project.name})`;
      await page
        .getByRole("textbox", { name: "Prompt", exact: true })
        .fill(question);
      for (const [i, name] of ["Floss", "Griddy", "Dab"].entries()) {
        await (await nameField(page, i + 1)).fill(name);
      }
      const save = page.getByRole("button", { name: "Save", exact: true });
      await save.click();
      await expect(page.getByText("Prompt created.")).toBeVisible();
      await (await nameField(page, 1)).fill("The Floss");
      await save.click();
      await expect(page.getByText("Prompt saved.")).toBeVisible();

      page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: "Delete prompt" }).click();
      await expect(page.getByText("Prompt deleted.")).toBeVisible();

      // The deleted prompt is out of the list.
      await page
        .getByRole("textbox", { name: "Search prompts" })
        .fill(question);
      await expect(
        page.getByRole("button").filter({ hasText: question })
      ).toHaveCount(0);
    });
  }
);
