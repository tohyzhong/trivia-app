import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { generateSync } from "otplib";
import { test, expect } from "../fixtures";
import { E2E_STAFF_MFA_SECRET } from "../../backend/scripts/e2eStaffSecret.js";

const STAFF_USER = "qasuper1";
const NEW_ADMIN = "qaplayer6";
const NEW_ADMIN_EMAIL = `${NEW_ADMIN}@example.test`;
const BAN_TARGET = process.env.USER1 ?? "qaplayer1";
const PASSWORD = process.env.ADMIN_PASSWORD;
const STEP_SECONDS = 30;
const RECOVERY_FORMAT = /^[0-9a-hjkmnp-tv-z]{4}(-[0-9a-hjkmnp-tv-z]{4}){3}$/;
const OUTBOX = path.join(
  process.env.E2E_OUT_DIR
    ? path.resolve(process.env.E2E_OUT_DIR)
    : path.join(process.cwd(), "test-results", "e2e-local"),
  "outbox"
);
const requireBackend = createRequire(
  path.join(__dirname, "..", "..", "backend", "package.json")
);
const mongoose = requireBackend("mongoose");
const lastSteps = new Map();

const nowStep = () => Math.floor(Date.now() / 1000 / STEP_SECONDS);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The server accepts only the step before, now and after and takes each step once, so a code of a
// spent step would be a refusal: take the next step the clock allows.
async function nextStaffCode(secret, account) {
  const stepMs = STEP_SECONDS * 1000;
  const left = stepMs - (Date.now() % stepMs);
  if (left < 1000) await wait(left + 50);
  const now = nowStep();
  const step = Math.max(now - 1, (lastSteps.get(account) ?? -2) + 1);
  if (step > now + 1) {
    await wait((step - 1) * stepMs - Date.now() + 50);
    return nextStaffCode(secret, account);
  }
  lastSteps.set(account, step);
  return generateSync({ secret, epoch: step * STEP_SECONDS });
}

function outboxFiles() {
  return fs.existsSync(OUTBOX) ? fs.readdirSync(OUTBOX) : [];
}

async function waitForMail(address, before) {
  const newFile = () =>
    outboxFiles().find(
      (name) => !before.has(name) && name.endsWith(`${address}.json`)
    );
  await expect.poll(newFile, { timeout: 5000 }).toBeTruthy();
  return JSON.parse(fs.readFileSync(path.join(OUTBOX, newFile()), "utf8"));
}

function tokenFromMail(message) {
  const token = /mfa-enrol#token=([\w.-]+)/.exec(message?.html ?? "")?.[1];
  if (!token) throw new Error("The enrolment mail has no link");
  return token;
}

async function fillLogin(page, username) {
  await page.goto("/auth/login");
  await page.getByPlaceholder("Username").fill(username);
  await page.getByPlaceholder("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Login" }).click();
}

async function signInStaff(staff, auditScreen) {
  await fillLogin(staff, STAFF_USER);
  const code = staff.getByPlaceholder("Authenticator or recovery code");
  await expect(code).toBeVisible();
  await auditScreen(staff, "mfa-step");
  await code.fill(await nextStaffCode(E2E_STAFF_MFA_SECRET, STAFF_USER));
  await staff.getByRole("button", { name: "Verify" }).click();
  await expect(staff.getByRole("button", { name: "Logout" })).toBeVisible();
}

async function enrolNewAdmin(actor, auditScreen, before) {
  await fillLogin(actor, NEW_ADMIN);
  await expect(
    actor.getByText(/We emailed you a link to set one up/)
  ).toBeVisible();
  const mail = await waitForMail(NEW_ADMIN_EMAIL, before);
  await actor.goto(`/auth/mfa-enrol#token=${tokenFromMail(mail)}`);
  await expect(
    actor.getByRole("heading", { name: "Set up your authenticator app" })
  ).toBeVisible();
  const secret = (
    await actor.locator("code.mfa-secret").first().innerText()
  ).trim();
  await expect(actor.locator("code.mfa-secret").nth(1)).toContainText(secret);
  await auditScreen(actor, "mfa-enrol");
  await actor
    .getByPlaceholder("6-digit code from the app")
    .fill(await nextStaffCode(secret, NEW_ADMIN));
  await actor.getByRole("button", { name: "Confirm" }).click();
  await expect(
    actor.getByRole("heading", { name: "Save your recovery codes" })
  ).toBeVisible();
  await expect(
    actor.getByRole("heading", { name: "Set up your authenticator app" })
  ).toHaveCount(0);
  const codes = await actor.locator(".mfa-codes li code").allInnerTexts();
  expect(codes).toHaveLength(10);
  for (const code of codes) expect(code).toMatch(RECOVERY_FORMAT);
  await auditScreen(actor, "mfa-enrol-recovery");
  await actor.getByRole("button", { name: "I have saved them" }).click();
  await expect(actor).toHaveURL(/\/auth\/login$/);
  // The codes are shown once: a fresh visit without a link has none.
  await actor.goto("/auth/mfa-enrol");
  await expect(
    actor.getByText("Open the link in the email we sent you to start.")
  ).toBeVisible();
  await expect(actor.locator(".mfa-codes li")).toHaveCount(0);
  return { secret, recoveryCodes: codes };
}

async function signInWithRecovery(actor, recoveryCode) {
  await fillLogin(actor, NEW_ADMIN);
  const code = actor.getByPlaceholder("Authenticator or recovery code");
  await expect(code).toBeVisible();
  await code.fill(recoveryCode);
  await actor.getByRole("button", { name: "Verify" }).click();
  await expect(actor.getByRole("button", { name: "Logout" })).toBeVisible();
}

async function setRole(page, username, code, buttonName, success) {
  await page.goto(`/profile/${username}/manage`);
  await expect(
    page.getByRole("heading", { name: `Manage ${username}'s Profile` })
  ).toBeVisible();
  await page.locator("#mfa-code").fill(code);
  await page.getByRole("button", { name: buttonName }).click();
  await expect(page.getByRole("alert")).toContainText(success);
}

async function banAndRestore(
  actor,
  auditScreen,
  secret,
  recoveryCodes,
  reason
) {
  await actor.goto(`/profile/${BAN_TARGET}/manage`);
  await expect(
    actor.getByRole("heading", { name: `Manage ${BAN_TARGET}'s Profile` })
  ).toBeVisible();
  await auditScreen(actor, "manage-user-code");
  await actor.getByLabel("Game ban reason").fill(reason);
  await actor.getByRole("button", { name: `Game Ban ${BAN_TARGET}` }).click();
  await expect(actor.getByRole("alert")).toContainText(
    "Enter your authenticator code first."
  );
  await expect(actor.locator(".ban-info-details")).toContainText(
    "Game Access Status: Allowed"
  );
  await actor.locator("#mfa-code").fill(await nextStaffCode(secret, NEW_ADMIN));
  await actor.getByRole("button", { name: `Game Ban ${BAN_TARGET}` }).click();
  await expect(actor.getByRole("alert")).toContainText(
    "User successfully banned"
  );
  await expect(actor.locator(".ban-info-details")).toContainText(
    "Game Access Status: Banned"
  );
  await actor.getByLabel("Game ban reason").fill(`restore ${reason}`);
  await actor.locator("#mfa-code").fill(recoveryCodes[1]);
  await actor.getByRole("button", { name: `Game Unban ${BAN_TARGET}` }).click();
  await expect(actor.getByRole("alert")).toContainText(
    "User successfully unbanned"
  );
  await expect(actor.locator(".ban-info-details")).toContainText(
    "Game Access Status: Allowed"
  );
}

// Puts the spare account and the ban target back as seeded, even when a step above failed.
async function restoreAccounts() {
  await mongoose.connect("mongodb://127.0.0.1:27018/e2e", {
    serverSelectionTimeoutMS: 5000
  });
  try {
    const users = mongoose.connection.collection("users");
    await users.updateOne(
      { username: NEW_ADMIN },
      { $set: { role: "user" }, $unset: { mfa: "" } }
    );
    await users.updateOne(
      { username: BAN_TARGET },
      { $set: { gameBan: false } }
    );
  } finally {
    await mongoose.disconnect();
  }
}

test.describe("Staff second factor", () => {
  test(
    "a staff member signs in with a code, enrols a new staff account, and confirms a ban with a fresh code",
    { tag: "@core" },
    async ({ browser, auditScreen }, testInfo) => {
      const staffContext = await browser.newContext();
      const actorContext = await browser.newContext();
      const staff = await staffContext.newPage();
      const actor = await actorContext.newPage();
      let failure;
      try {
        await signInStaff(staff, auditScreen);
        await setRole(
          staff,
          NEW_ADMIN,
          await nextStaffCode(E2E_STAFF_MFA_SECRET, STAFF_USER),
          "Promote to Admin",
          "User role changed to admin"
        );
        const before = new Set(outboxFiles());
        const { secret, recoveryCodes } = await enrolNewAdmin(
          actor,
          auditScreen,
          before
        );
        await signInWithRecovery(actor, recoveryCodes[0]);
        const reason = `staff second factor ${testInfo.project.name} ${Date.now()}`;
        await banAndRestore(actor, auditScreen, secret, recoveryCodes, reason);
        await setRole(
          staff,
          NEW_ADMIN,
          await nextStaffCode(E2E_STAFF_MFA_SECRET, STAFF_USER),
          "Demote to User",
          "User role changed to user"
        );
      } catch (error) {
        failure = error;
      } finally {
        await Promise.all([staffContext.close(), actorContext.close()]);
        try {
          await restoreAccounts();
        } catch (error) {
          failure ??= error;
        }
      }
      if (failure) throw failure;
    }
  );
});
