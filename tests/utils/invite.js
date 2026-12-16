import { openSection } from "./phone";

/** Copies the lobby's invite link with its button and returns it from the clipboard as a URL. */
export async function copyInviteLink(hostPage) {
  await openSection(hostPage, "Players");
  await hostPage.click("button.invite-link");
  return new URL(await hostPage.evaluate(() => navigator.clipboard.readText()));
}
