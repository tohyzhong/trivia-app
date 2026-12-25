import { test, expect } from "../fixtures";
import { loginViaAPI } from "../utils/login";
import { copyInviteLink } from "../utils/invite";
import { isPhone, openSection } from "../utils/phone";
import { lockIn, readyForNext } from "../utils/round";

const API = "http://localhost:8080/api";
const HEADERS = { Origin: "http://localhost:5173" };

// The cheapest set with both markers: the frame twinkles (sudden) and breathes, the aura moves
// smoothly. 1,000 of the account's coins, once: later specs keep the rest.
const WORN = {
  frame: "rizz-glow",
  colour: "lowkey-lime",
  title: "npc"
};
const HOST_FRAME = /^Rizz Glow frame/;

// requireCsrf needs the csrfToken cookie value echoed in x-csrf-token on writes; read it
// the way tests/utils/login.js does, from the /csrf-token answer (body, else Set-Cookie).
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

const post = async (page, path, data) =>
  page.request.post(`${API}/shop/${path}`, {
    headers: { ...HEADERS, "x-csrf-token": await csrfToken(page) },
    data
  });

/** Buys what is not owned yet and puts it on: a retried run finds it already bought. */
async function wear(page) {
  for (const [kind, id] of Object.entries(WORN)) {
    const bought = await post(page, "buy-cosmetic", { id });
    expect([200, 409]).toContain(bought.status());
    expect((await post(page, "equip-cosmetic", { kind, id })).ok()).toBe(true);
  }
}

async function takeOff(page) {
  for (const kind of Object.keys(WORN)) {
    const off = await post(page, "equip-cosmetic", { kind, id: null });
    expect(off.ok()).toBe(true);
  }
}

/** The cosmetic animations running now, by the marker in their names. */
const running = (page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        (animation) =>
          animation instanceof CSSAnimation &&
          animation.playState === "running" &&
          /^(smooth|sudden)-/.test(animation.animationName)
      )
      .map((animation) => ({
        mark: animation.animationName.split("-")[0],
        inCard: !!animation.effect.target.closest(
          ".question-display-container"
        ),
        start: animation.startTime
      }))
  );

const marked = (animations, mark) =>
  animations.filter((animation) => animation.mark === mark).length;

/**
 * Reloads under another setting. A reload aborts requests still in flight and each one logs a
 * console error, so it waits for `settled`: something on screen only once they have answered.
 */
const choose = async (page, effects, settled) => {
  await expect(settled()).toBeVisible();
  await page.evaluate(
    (value) =>
      localStorage.setItem(
        "displaySettings",
        JSON.stringify({ cosmeticEffects: value })
      ),
    effects
  );
  await page.reload();
};

/** What runs on this screen under each of the three settings and under reduced motion. */
async function expectMotion(page, shown, { sudden, settled = shown }) {
  await choose(page, "full", settled);
  await expect(shown()).toBeVisible();
  const full = await running(page);
  expect(marked(full, "smooth")).toBeGreaterThan(0);
  expect(marked(full, "sudden") > 0).toBe(sudden);

  await choose(page, "calm", settled);
  await expect(shown()).toBeVisible();
  const calm = await running(page);
  expect(marked(calm, "smooth")).toBeGreaterThan(0);
  expect(marked(calm, "sudden")).toBe(0);

  await choose(page, "off", settled);
  await expect(shown()).toBeVisible();
  expect(await running(page)).toEqual([]);

  await choose(page, "full", settled);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(shown()).toBeVisible();
  expect(await running(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

/**
 * The match screen with its question open, under each setting and under reduced motion: nothing
 * sudden, nothing in the question card, and nothing at all where the effects are off. `strip` says
 * whether the players are on the screen: a phone keeps them in a sheet.
 */
async function expectQuietQuestion(page, { strip }) {
  const open = () => page.locator("[data-question-open]").waitFor();
  const check = async (moving) => {
    await open();
    const now = await running(page);
    expect(marked(now, "sudden")).toBe(0);
    expect(now.filter((animation) => animation.inCard)).toEqual([]);
    if (!moving) expect(now).toEqual([]);
    else if (strip) expect(marked(now, "smooth")).toBeGreaterThan(0);
  };

  const settled = () => page.locator("[data-question-open]");
  await choose(page, "calm", settled);
  await check(true);
  await choose(page, "off", settled);
  await check(false);
  await choose(page, "full", settled);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await check(false);
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

/**
 * Notes in the page when the next question opens: two frames on, whatever came with it has its
 * start time, and anything that starts later started after the question opened.
 */
const markNextOpening = (page) =>
  page.evaluate(() => {
    window.openedAt = null;
    new MutationObserver((_, observer) => {
      if (!document.querySelector("[data-question-open]")) return;
      observer.disconnect();
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          window.openedAt = document.timeline.currentTime;
        })
      );
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-question-open"]
    });
  });

/** Plays the first question and waits until the second has been open for a while. */
async function playRoundUpToTheNextOpening(page, guestPage) {
  for (const player of [page, guestPage]) {
    await player.click("text=Correct Answer");
    await lockIn(player);
  }
  // watched from the reveal, while no question is open
  await expect(page.locator("[data-question-open]")).toHaveCount(0);
  await markNextOpening(page);
  for (const player of [page, guestPage]) await readyForNext(player);
  await page.waitForFunction(() => window.openedAt !== null);
  // the countdown having moved on, whatever would start late has started
  await expect(page.locator(".numeric-timer")).toHaveText(/^5[0-8]\./);
}

/** A two-player lobby: the host, who wears the items, and a guest the host has let in. */
async function seatTwo(hostPage, guestPage) {
  await loginViaAPI(hostPage, 3);
  await wear(hostPage);
  await hostPage.click("text=Play Multiplayer!");
  await hostPage.click("text=Versus - Classic");
  await openSection(hostPage, "Settings");
  // Three: the range the lobby accepts starts at 3, and the strip needs a second opening.
  await hostPage.fill('input[name="numQuestions"]', "3");
  await hostPage.fill('input[name="timePerQuestion"]', "60");
  await hostPage.uncheck('input[name="categories"][value="General"]');
  await hostPage.check('input[name="categories"][value="Testing"]');
  await hostPage.click("button.save-settings-button");
  const invite = (await copyInviteLink(hostPage)).pathname;

  await loginViaAPI(guestPage, 2);
  await guestPage.goto(invite);
  // a phone hides the players, and their Approve button, while another section is open
  await openSection(hostPage, "Players");
  await hostPage.click("button.approve-join");
}

test.describe("Cosmetics on other screens", () => {
  test(
    "a frame shows to the other player, and the effects follow the setting",
    { tag: "@core" },
    async ({ browser, page }) => {
      test.setTimeout(180_000);
      const guestContext = await browser.newContext();
      const guestPage = await guestContext.newPage();
      await seatTwo(page, guestPage);
      const frameOn = (on) => () =>
        on.getByRole("img", { name: HOST_FRAME }).first();

      await openSection(guestPage, "Players");
      await expect(frameOn(guestPage)()).toBeVisible();
      await expectMotion(page, frameOn(page), { sudden: true });

      // With a question open only smooth motion runs, none in the card, none newly started.
      await guestPage.click("button.ready-button");
      await page.click("button.ready-button");
      await page.click("button.start-button");
      await page.locator("[data-question-open]").waitFor();
      await guestPage.locator("[data-question-open]").waitFor();
      await playRoundUpToTheNextOpening(page, guestPage);
      const open = await running(page);
      expect(marked(open, "sudden")).toBe(0);
      expect(open.filter((animation) => animation.inCard)).toEqual([]);
      // a phone keeps the players in a sheet, which starts its animations when opened
      if (!isPhone(page)) {
        expect(marked(open, "smooth")).toBeGreaterThan(0);
        const openedAt = await page.evaluate(() => window.openedAt);
        expect(open.filter(({ start }) => start > openedAt)).toEqual([]);
      }
      // Each reload starts every animation anew, so the late-start check above comes first.
      await expectQuietQuestion(page, { strip: !isPhone(page) });

      await page.goto("http://localhost:5173/profile");
      const header = () =>
        page
          .getByRole("region", { name: "Progress" })
          .getByRole("img", { name: HOST_FRAME });
      // the collection arrives after the profile, so it is the last thing to wait for
      const collection = () =>
        page.getByRole("tablist", { name: "Collection" });
      await expectMotion(page, header, { sudden: true, settled: collection });
      await takeOff(page);
      await guestContext.close();
    }
  );

  // Not in the core lane: the figure means something only on a quiet machine.
  test("eight players in the heaviest items keep 30 frames a second on a slow phone", async ({
    page
  }) => {
    test.skip(!isPhone(page), "the bar is set for a phone");
    const heavy = {
      ready: false,
      profilePicture: "",
      level: 800,
      prestige: 10,
      equipped: {
        frame: "brainrot-flame",
        colour: "mythic-magenta",
        title: "title-800"
      }
    };
    // The accounts seeded are too few for eight: the lobby's answer is filled up to eight.
    await page.route("**/api/lobby/connect/**", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const host = body.lobbyDetails.host;
      body.lobbyDetails.players = Object.fromEntries(
        [host, ...[1, 2, 3, 4, 5, 6, 7].map((n) => `heavy${n}`)].map((name) => [
          name,
          heavy
        ])
      );
      await route.fulfill({ response, json: body });
    });
    await loginViaAPI(page, 3);
    await page.click("text=Play Multiplayer!");
    await page.click("text=Versus - Classic");
    await openSection(page, "Players");
    await expect(page.getByText("heavy7")).toBeVisible();

    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const framesPerSecond = await page.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 0;
          const from = performance.now();
          const tick = (now) => {
            frames += 1;
            if (now - from < 5000) requestAnimationFrame(tick);
            else resolve((1000 * frames) / (now - from));
          };
          requestAnimationFrame(tick);
        })
    );
    await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });

    expect(framesPerSecond).toBeGreaterThanOrEqual(30);
  });
});
