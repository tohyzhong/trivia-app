import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { openSection, rectOf } from "../utils/phone";

const CLIPBOARD = { permissions: ["clipboard-read", "clipboard-write"] };

test(
  "a friend joins a lobby by typing its room code",
  { tag: "@core" },
  async ({ browser }) => {
    const hostContext = await browser.newContext(CLIPBOARD);
    const guestContext = await browser.newContext();
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    await loginViaAPI(hostPage, 1);
    await hostPage.getByRole("button", { name: "Play Multiplayer!" }).click();
    await hostPage.getByText("Co-op - Classic").click();
    await openSection(hostPage, "Players");
    await hostPage.getByRole("button", { name: "Copy code" }).click();
    const code = await hostPage.evaluate(() => navigator.clipboard.readText());
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);

    await loginViaAPI(guestPage, 2);
    await guestPage.goto("/play");
    await guestPage
      .getByRole("textbox", { name: "Join with code" })
      .fill(code.toLowerCase());
    await guestPage.getByRole("button", { name: "Join", exact: true }).click();
    const waiting = guestPage.getByRole("heading", {
      name: "Waiting for host to approve your request..."
    });
    await expect(waiting).toBeVisible();
    const { left, right } = await rectOf(waiting);
    expect(left).toBeGreaterThanOrEqual(24);
    expect(right).toBeLessThanOrEqual(guestPage.viewportSize().width - 24);

    await hostPage.locator("button.approve-join").click();
    await expect(guestPage.getByText(code, { exact: true })).toBeVisible();

    await guestPage.getByRole("button", { name: "Leave" }).click();
    await hostPage.getByRole("button", { name: "Leave" }).click();
    await hostContext.close();
    await guestContext.close();
  }
);
