// The phone layout keeps some controls behind the menu button or in the chat sheet. Each step shows
// them there and does nothing on a wide screen.
const isPhone = (page) => page.viewportSize().width < 768;

async function expand(toggle) {
  if ((await toggle.getAttribute("aria-expanded")) === "false") {
    await toggle.click();
  }
}

/** The navigation: Play, the pages, the profile link and Logout. */
export async function openMenu(page) {
  if (isPhone(page)) {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  }
}

export async function openChat(page) {
  if (isPhone(page)) await expand(page.getByRole("button", { name: /^Chat/ }));
}

export async function closeChat(page) {
  if (isPhone(page)) {
    await page.getByRole("button", { name: "Close chat" }).click();
  }
}
