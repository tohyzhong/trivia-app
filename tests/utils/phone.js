// The phone layout keeps the navigation behind the menu button. Each step shows it there and does
// nothing on a wide screen.
const isPhone = (page) => page.viewportSize().width < 768;

/** The navigation: Play, the pages, the profile link and Logout. */
export async function openMenu(page) {
  if (isPhone(page)) {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  }
}
