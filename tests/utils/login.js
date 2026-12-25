import { expect } from "@playwright/test";
import dotenv from "dotenv";
import { generate } from "otplib";
import { E2E_STAFF_MFA_SECRET } from "../../backend/scripts/e2eStaffSecret.js";
import { openMenu } from "./phone";
dotenv.config();

const API = "http://localhost:8080/api";
const STEP_SECONDS = 30;
const HEADERS = {
  "Content-Type": "application/json",
  // Playwright's request context sends no Origin, which the API refuses on a write.
  Origin: "http://localhost:5173"
};

const stepOf = (ms) => Math.floor(ms / 1000 / STEP_SECONDS);

// The step of the code this process sent last. A refused code counts toward the account's lock, so
// the helper never sends one it knows is used: the server takes the code of each 30 s step once and
// accepts only the step before, now and after, so when the next step is already used it waits for
// the clock instead.
let lastStep = -1;

// The CSRF token the writes below echo: page.request shares the browser context's
// cookie jar, so the csrfToken cookie this GET sets is sent on the following POSTs.
async function csrfToken(page) {
  const res = await page.request.get(`${API}/csrf-token`, { headers: HEADERS });
  if (!res.ok()) {
    throw new Error(`CSRF token request failed with status ${res.status()}`);
  }
  const body = await res.json().catch(() => ({}));
  if (body.csrfToken) return body.csrfToken;
  const match = res.headers()["set-cookie"]?.match(/csrfToken=([^;]+)/);
  if (match) return match[1];
  throw new Error("No CSRF token in response");
}

// A staff login ends in a code step; the seeded staff accounts hold E2E_STAFF_MFA_SECRET.
async function completeSecondFactor(page, headers) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (lastStep + 1 > stepOf(Date.now()) + 1) {
      await page.waitForTimeout(
        (stepOf(Date.now()) + 1) * STEP_SECONDS * 1000 - Date.now() + 100
      );
    }
    lastStep = Math.max(stepOf(Date.now()), lastStep + 1);
    const code = await generate({
      secret: E2E_STAFF_MFA_SECRET,
      epoch: lastStep * STEP_SECONDS
    });
    const res = await page.request.post(`${API}/mfa/verify`, {
      headers,
      data: { code }
    });
    if (res.ok()) return res;
    // 400: another process used this step; the next attempt takes the following one.
    if (res.status() !== 400) {
      throw new Error(`Second factor failed with status ${res.status()}`);
    }
  }
  throw new Error("Second factor refused every code");
}

async function signInViaAPI(page, credentials) {
  await page.goto("/");
  // the next navigation aborts requests still in flight and logs a console error for each
  await page.waitForLoadState("networkidle");
  const headers = {
    ...HEADERS,
    "x-csrf-token": await csrfToken(page)
  };
  let res = await page.request.post(`${API}/auth/login`, {
    headers,
    data: credentials
  });

  if (!res.ok()) {
    throw new Error(`Login failed with status ${res.status()}`);
  }
  if ((await res.json()).mfa === "code") {
    res = await completeSecondFactor(page, headers);
  }

  const cookiesHeader = res.headers()["set-cookie"];
  if (!cookiesHeader) {
    throw new Error("No Set-Cookie header in response");
  }

  const tokenMatch = cookiesHeader.match(/token=([^;]+)/);
  if (!tokenMatch) {
    throw new Error("Token cookie not found");
  }

  const token = tokenMatch[1];

  await page.context().addCookies([
    {
      name: "token",
      value: token,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      secure: false,
      sameSite: "Lax"
    }
  ]);
}

// Opens the game page. A player who still sits in a lobby from an earlier test is taken into it,
// and leaves it here. The server's answer says whether there is one, and Leave is looked up at the
// click: a match that ends meanwhile puts another screen, with its own button, in its place.
async function leaveEarlierLobby(page) {
  const checked = page.waitForResponse((res) =>
    res.url().endsWith("/api/lobby/check")
  );
  await page.click("button.play-button");
  const { lobbyId } = await (await checked).json();
  if (!lobbyId) return;
  await page.locator("button.leave-button").click();
  await expect(page).toHaveURL(/\/play$/);
}

// Players 4 to 6 are seeded accounts with no variables of their own: they share the first password.
const playerCredentials = (userIndex) =>
  userIndex > 3
    ? { username: `qaplayer${userIndex}`, password: process.env.PASSWORD1 }
    : {
        username: process.env[`USER${userIndex}`],
        password: process.env[`PASSWORD${userIndex}`]
      };

export async function loginViaAPI(page, userIndex) {
  await signInViaAPI(page, playerCredentials(userIndex));

  await page.goto("http://localhost:5173");
  // a reload while the token check is in flight aborts it and logs a console error
  await page.waitForLoadState("networkidle");
  await page.reload();
  await openMenu(page);
  await leaveEarlierLobby(page);
}

export async function loginAdminViaAPI(page) {
  await signInViaAPI(page, {
    username: process.env.ADMIN_USER,
    password: process.env.ADMIN_PASSWORD
  });
  await page.goto("/");
}
