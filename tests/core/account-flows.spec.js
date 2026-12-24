import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { test, expect } from "../fixtures";

const ROOT = path.resolve(__dirname, "..", "..");
const OUTBOX = path.join(
  process.env.E2E_OUT_DIR ?? path.join(ROOT, "test-results", "e2e-local"),
  "outbox"
);
const API = "http://localhost:8080/api";
const ORIGIN = "http://localhost:5173";
const INITIAL_PASSWORD = "qa-flow-initial-pw-2026";
const NEW_PASSWORD = "qa-flow-changed-pw-2026";
const LOGIN_REFUSAL = {
  method: "POST",
  path: /^\/api\/auth\/login$/,
  status: 401
};

// A throwaway account of this run and project: 15 alphanumeric characters at most.
function uniqueAccount(tag) {
  const id = `${Date.now().toString(36)}${randomUUID().slice(0, 3)}`;
  const username = `qa${tag}${id}`.toLowerCase();
  return {
    username,
    email: `${username}@example.test`,
    password: INITIAL_PASSWORD
  };
}

function mailFiles() {
  try {
    return fs
      .readdirSync(OUTBOX)
      .filter((file) => file.endsWith(".json"))
      .sort();
  } catch {
    return [];
  }
}

function parseMail(file) {
  try {
    return JSON.parse(fs.readFileSync(path.join(OUTBOX, file), "utf8"));
  } catch {
    return null;
  }
}

// The outbox file name replaces punctuation with "_", so recipient matching reads the mail.
function recipientsOf(mail) {
  return Array.isArray(mail?.to) ? mail.to.map((entry) => entry.address) : [];
}

async function mailTo(address, subject) {
  let found = null;
  await expect
    .poll(
      () => {
        for (const file of mailFiles().reverse()) {
          const mail = parseMail(file);
          if (
            mail?.subject === subject &&
            recipientsOf(mail).includes(address)
          ) {
            found = mail;
            return file;
          }
        }
        return "";
      },
      { message: `mail "${subject}" to ${address}`, timeout: 15_000 }
    )
    .not.toBe("");
  return found;
}

async function mailedLink(address, subject) {
  const mail = await mailTo(address, subject);
  const href = /href="([^"]+)"/.exec(mail.html ?? "")?.[1];
  expect(href, `link in "${subject}" mail to ${address}`).toBeTruthy();
  return href.replace(/&amp;/g, "&");
}

function captureDialogs(page) {
  const messages = [];
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    dialog.accept();
  });
  return messages;
}

async function registerAccount(request, account) {
  const res = await request.post(`${API}/auth/register`, {
    headers: { Origin: ORIGIN },
    data: {
      email: account.email,
      username: account.username,
      password: account.password
    }
  });
  expect(res.status()).toBe(201);
}

// Marks a seeded account verified through its mailed link, so only the flow under test
// deals with verification mail.
async function verifySeededAccount(request, account) {
  const link = await mailedLink(
    account.email,
    "Please verify your email address"
  );
  const token = new URLSearchParams(new URL(link).hash.slice(1)).get("token");
  const res = await request.post(`${API}/auth/verify`, {
    headers: { Origin: ORIGIN },
    data: { token }
  });
  expect(res.status()).toBe(200);
}

async function fillLogin(page, username, password) {
  await page.goto("/auth/login");
  await page.getByPlaceholder("Username").fill(username);
  await page.getByPlaceholder("Password").fill(password);
  await page.locator("form").getByRole("button", { name: "Login" }).click();
}

async function expectSignedIn(page, username) {
  await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
  await expect(
    page.getByRole("navigation").getByRole("link", { name: username })
  ).toBeVisible();
}

async function expectLoginRefused(page, expectRefusal, username, password) {
  await page.goto("/auth/login");
  await page.getByPlaceholder("Username").fill(username);
  await page.getByPlaceholder("Password").fill(password);
  await expectRefusal(page, LOGIN_REFUSAL, () =>
    page.locator("form").getByRole("button", { name: "Login" }).click()
  );
  await expect(page.locator("form .error")).toHaveText(
    "Invalid username or password"
  );
}

async function openSettings(page, account) {
  await page.goto("/settings");
  await expect(
    page.getByRole("heading", { name: "Profile Settings" })
  ).toBeVisible();
  await page.locator("#current-password").fill(account.password);
}

async function confirmMailedAction(page, link, prompt, outcome) {
  await page.goto(link);
  await expect(page.getByText(prompt)).toBeVisible();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText(outcome)).toBeVisible();
}

async function resetPasswordFlow(page, { request, expectRefusal }) {
  const account = uniqueAccount("rs");
  await registerAccount(request, account);
  const dialogs = captureDialogs(page);

  await page.goto("/auth/forgotpassword");
  await page.getByPlaceholder("Email").fill(account.email);
  await page.getByRole("button", { name: "Send Email" }).click();
  await expect(page.locator(".email-sent-message")).toContainText(
    account.email
  );

  const link = await mailedLink(account.email, "Password Reset Request");
  // The link shares the request page's path: load another route first so opening
  // the mailed fragment starts a fresh page.
  await page.goto("/");
  await page.goto(link);
  await expect(
    page.getByRole("heading", { name: `Password Reset (${account.email})` })
  ).toBeVisible();
  await page
    .getByPlaceholder("New Password", { exact: true })
    .fill(NEW_PASSWORD);
  await page
    .getByPlaceholder("Confirm New Password", { exact: true })
    .fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Reset Password" }).click();

  await expect(page).toHaveURL(/\/auth\/login$/);
  expect(dialogs.join("\n")).toContain("Password reset successfully");

  await expectLoginRefused(
    page,
    expectRefusal,
    account.username,
    account.password
  );
  await fillLogin(page, account.username, NEW_PASSWORD);
  await expectSignedIn(page, account.username);
}

async function verifyAccountFlow(page, { request }) {
  const account = uniqueAccount("vf");
  await registerAccount(request, account);
  const link = await mailedLink(
    account.email,
    "Please verify your email address"
  );

  await confirmMailedAction(
    page,
    link,
    "Confirm that you want to verify your email address.",
    "User verified successfully!"
  );

  await fillLogin(page, account.username, account.password);
  await expectSignedIn(page, account.username);
  await page.goto("/settings");
  await expect(page.getByText("Username:")).toBeVisible();
  await expect(page.locator(".verification-status")).toHaveText("Verified");
  await expect(
    page.getByRole("button", { name: "Verify", exact: true })
  ).toHaveCount(0);
}

async function changeEmailFlow(page, { request }) {
  const account = uniqueAccount("em");
  await registerAccount(request, account);
  await verifySeededAccount(request, account);
  const newEmail = `changed-${randomUUID().slice(0, 8)}@example.test`;

  await fillLogin(page, account.username, account.password);
  await expectSignedIn(page, account.username);
  await openSettings(page, account);

  await page.locator("#new-email").fill(newEmail);
  await page.getByRole("button", { name: "Request Email Change" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Email change request sent! Please check your new email to verify the change."
  );

  const link = await mailedLink(newEmail, "Change Email Verification");
  await confirmMailedAction(
    page,
    link,
    "Confirm that you want to change your email address.",
    "Email changed successfully"
  );
  const notice = await mailTo(account.email, "Email Change Notification");
  expect(notice.to?.[0]?.address).toBe(account.email);

  await fillLogin(page, account.username, account.password);
  await expectSignedIn(page, account.username);
  await page.goto("/settings");
  const details = page.locator(".user-info-details");
  await expect(details).toContainText(newEmail);
  await expect(details).not.toContainText(account.email);
}

async function changePasswordFlow(page, { request, expectRefusal }) {
  const account = uniqueAccount("pw");
  await registerAccount(request, account);
  await verifySeededAccount(request, account);
  const dialogs = captureDialogs(page);

  await fillLogin(page, account.username, account.password);
  await expectSignedIn(page, account.username);
  await openSettings(page, account);

  await page.getByRole("button", { name: "Request Password Reset" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Password reset request sent! Please check your email for further instructions."
  );

  const link = await mailedLink(account.email, "Change Password Verification");
  await page.goto(link);
  await expect(
    page.getByRole("heading", { name: "Change Your Password" })
  ).toBeVisible();
  await page.locator("#new-password").fill(NEW_PASSWORD);
  await page.locator("#confirm-new-password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Submit New Password" }).click();

  await expect(page).toHaveURL(/\/auth\/login$/);
  expect(dialogs.join("\n")).toContain("Password changed successfully");

  await expectLoginRefused(
    page,
    expectRefusal,
    account.username,
    account.password
  );
  await fillLogin(page, account.username, NEW_PASSWORD);
  await expectSignedIn(page, account.username);
}

async function deleteAccountFlow(page, { request, expectRefusal }) {
  const account = uniqueAccount("dl");
  await registerAccount(request, account);
  await verifySeededAccount(request, account);

  await fillLogin(page, account.username, account.password);
  await expectSignedIn(page, account.username);
  await openSettings(page, account);

  await page.getByRole("button", { name: "Delete Account" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Please check your email to confirm account deletion."
  );

  const link = await mailedLink(account.email, "Delete Account Verification");
  await confirmMailedAction(
    page,
    link,
    "Confirm that you want to permanently delete your account.",
    "Account deleted successfully"
  );

  await expectLoginRefused(
    page,
    expectRefusal,
    account.username,
    account.password
  );
}

test.describe("Account link flows", () => {
  test(
    "resets a forgotten password through the mailed link",
    { tag: "@core" },
    async ({ page, request, expectRefusal }) =>
      resetPasswordFlow(page, { request, expectRefusal })
  );

  test(
    "verifies a new account through the mailed link",
    { tag: "@core" },
    async ({ page, request }) => verifyAccountFlow(page, { request })
  );

  test(
    "changes an account's email through the mailed confirm link",
    { tag: "@core" },
    async ({ page, request }) => changeEmailFlow(page, { request })
  );

  test(
    "changes a password through the mailed link",
    { tag: "@core" },
    async ({ page, request, expectRefusal }) =>
      changePasswordFlow(page, { request, expectRefusal })
  );

  test(
    "deletes an account through the mailed confirmation link",
    { tag: "@core" },
    async ({ page, request, expectRefusal }) =>
      deleteAccountFlow(page, { request, expectRefusal })
  );
});
