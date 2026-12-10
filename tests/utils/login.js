import dotenv from "dotenv";
dotenv.config();

async function signInViaAPI(page, credentials) {
  await page.goto("/");
  // the next navigation aborts requests still in flight and logs a console error for each
  await page.waitForLoadState("networkidle");
  const res = await page.request.post("http://localhost:8080/api/auth/login", {
    headers: {
      "Content-Type": "application/json",
      // Playwright's request context sends no Origin, which the API refuses on a write.
      Origin: "http://localhost:5173"
    },
    data: credentials
  });

  if (!res.ok()) {
    throw new Error(`Login failed with status ${res.status()}`);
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

export async function loginViaAPI(page, userIndex) {
  await signInViaAPI(
    page,
    userIndex === 1
      ? { username: process.env.USER1, password: process.env.PASSWORD1 }
      : userIndex === 2
        ? { username: process.env.USER2, password: process.env.PASSWORD2 }
        : { username: process.env.USER3, password: process.env.PASSWORD3 }
  );

  await page.goto("http://localhost:5173");
  // a reload while the token check is in flight aborts it and logs a console error
  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.click("button.play-button");
  await page.waitForTimeout(2000);
  let leaveButton = await page.$(".leave-button");
  if (leaveButton) {
    await leaveButton.click();
  }
}

export async function loginAdminViaAPI(page) {
  await signInViaAPI(page, {
    username: process.env.ADMIN_USER,
    password: process.env.ADMIN_PASSWORD
  });
  await page.goto("/");
}
