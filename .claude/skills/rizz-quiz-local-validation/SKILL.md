---
name: rizz-quiz-local-validation
description: How to start, check and stop The Rizz Quiz (meme trivia web game, trivia-app repo) on the local disposable stack, which seeded qa* account to use for which journey, and how to run the end-to-end closure run, screenshots, UI/spacing review and reproduction scripts against it. Use this skill before you run, smoke-test, validate or e2e-test the game locally, before you close any subphase or phase of the implementation plan (REQ-007), before you run Playwright specs, capture screenshots, run a spacing or alignment audit, or run a reproduction script from a review, and whenever a task says "local build", "local stack", "e2e", "closure run", "smoke test", "desktop 1080", "phone 390", "qaplayer", "seed users" or "start local". Load it even when the task only mentions one of these pieces, because the ports, accounts, viewports and safety rules are easy to get wrong from memory.
---

# The Rizz Quiz: local validation

Everything here runs on one machine against a disposable MongoDB and synthetic accounts. Nothing touches the deployed GCP, Mongo Atlas, Stripe or Gmail services.

Claude Code loads this skill when a task matches the description; you can also invoke it explicitly as `/rizz-quiz-local-validation`.

## Context: read before acting

- This skill and its references (the four files under `references/` in this folder).
- The repository's end-to-end runner: `scripts/e2e-local.sh`. It builds the frontend, serves the bundle, seeds a disposable database, starts the backend with `scripts/e2e/offline-guard.mjs` and `scripts/e2e/mail-outbox.mjs` preloaded, and runs Playwright.
- The account seeder: `backend/scripts/seed-e2e.js` (player, admin and superadmin accounts; password from `E2E_PASSWORD`).
- Backend settings: `backend/.env.example` documents every variable. Make your local copy by copying the example file as a file operation (never by opening or copying a real `.env`), and fill in dummy local values only - never real service credentials, and never commit the copy.
- The plan or decision record for the change (closure runs and their gates; the plan guideline REQ-007).
- The findings register and the reproduction scripts from earlier reviews: kept outside the repository with the project's records; ask the maintainer for the current copies.

## Hard rules

- Local only. The backend runs with `scripts/e2e/offline-guard.mjs` (blocks every non-loopback outbound TCP connection) and `scripts/e2e/mail-outbox.mjs` (writes email to outbox files instead of sending) preloaded; `scripts/e2e-local.sh` wires both. For a manual start, pass them the same way the runner does: `NODE_OPTIONS="--import=<file URL of scripts/e2e/offline-guard.mjs> --import=<file URL of scripts/e2e/mail-outbox.mjs>"`. Never start the backend without them, never add real service credentials, never point a script at a non-local URL or database.
- Disposable database only: MongoDB `127.0.0.1:27018` (`development` for the dev stack, `e2e` for the runner: the backend appends `NODE_ENV` to `CONNECTION_STRING`, so the runner sets `NODE_ENV=e2e`). Never use any other connection string.
- Never open, print or copy any `.env` file (root, `backend/`, `frontend/`) or any key or token file. `backend/.env.example` documents the variables; the seeded accounts take their password from the `E2E_PASSWORD` environment variable, so nothing needs to be read (see Accounts).
- Keep screenshots, logs and test output out of the repository. No commit, push or pull request without the maintainer's approval.
- One stack at a time: the ports are fixed (5173, 8080, 27018). Never stop a process you did not start; stop what you started when you are done.
- Heavy runs (Playwright, browsers, builds) run with one Playwright worker (`workers: 1` in `playwright.config.js` already sets this). Check host load and free memory first (below).

## 1. Stack: start, check, stop

| Piece     | Where                   | Notes                                                                                                                                                                                                |
| --------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MongoDB 7 | `127.0.0.1:27018`       | one-member replica set `rs0` (the server writes audited staff actions in transactions, which a plain mongod refuses); DB `development` for the dev stack, `e2e` for the runner                       |
| Backend   | `http://localhost:8080` | `node index.js` in `backend/` (settings from the environment or `backend/.env`; `PORT` and `FRONTEND_URL` are required, the server applies no default port); the runner starts it with both preloads |
| Frontend  | `http://localhost:5173` | `npx vite --port 5173 --strictPort` in `frontend/` (the root `npm run dev` also starts the backend, but without its preloads - never use it for game runs)                                           |

Before a heavy run, check the host: read total CPU load and free memory, keep about 20 % of the machine's threads free, and do not start while the machine is busy or other builds and browsers are running.

Start the dev stack: the frontend with `npx vite --port 5173 --strictPort` in `frontend/`, and the backend with the command below (the root `npm run dev` starts the backend without its preloads, so it is not a game-run path). The backend needs its two preloads and its settings from the environment; start it from `backend/` with dummy local values, never real service credentials:

```bash
CONNECTION_STRING="mongodb://127.0.0.1:27018/" NODE_ENV=development \
PORT=8080 FRONTEND_URL=http://localhost:5173 \
JWT_SECRET=<any 32+ random bytes> \
STRIPE_SECRET_KEY=dummy-local STRIPE_WEBHOOK_SECRET=dummy-local \
EMAIL_USER=dummy@example.test EMAIL_PASS=dummy \
NODE_OPTIONS="--import=<file URL of ../scripts/e2e/offline-guard.mjs> --import=<file URL of ../scripts/e2e/mail-outbox.mjs>" \
node index.js
```

The repository has no seeder for the `development` database: the development seeder is kept with the maintainer's local records outside the repository (ask the maintainer). For anything that needs seeded accounts, use `scripts/e2e-local.sh`, the runnable path for browser tests and closure runs (below) - it drops and seeds the disposable `e2e` database with `backend/scripts/seed-e2e.js` on every run.

End-to-end runs (the runnable path for browser tests and closure runs):

```bash
E2E_PASSWORD=<the seeded password> bash scripts/e2e-local.sh            # full suite, both viewports
E2E_PASSWORD=<the seeded password> bash scripts/e2e-local.sh --core     # the @core journeys
E2E_PASSWORD=<the seeded password> bash scripts/e2e-local.sh --grep <pattern> [--project desktop-1080|phone-390]
```

The runner owns its servers: stop the dev stack first (ports 5173 and 8080), keep mongod on 27018 running. It writes logs, the mail outbox and Playwright output under `E2E_OUT_DIR` (default `test-results/e2e-local`). Run it from the checkout under test.

Readiness checks. Vite binds IPv6 `::1`, so probe `localhost`, never `127.0.0.1:5173`:

```bash
(exec 3<>/dev/tcp/127.0.0.1/27018) 2>/dev/null && echo mongo up
curl -s -o /dev/null -w "frontend %{http_code}\n" http://localhost:5173/    # 200
curl -s -o /dev/null -w "backend %{http_code}\n" http://localhost:8080/     # 404 means up (no health route); 000 means down
```

The backend is ready when its log shows `Server is running on port 8080` and `Questions added.` Poll with a bounded loop (`for i in $(seq 1 30); ...`), not an open-ended wait.

Stop: stop the background task or process you started (dev stack); the e2e runner stops what it started itself and leaves mongod alone.

Gotchas:

- MongoDB must run as a replica set: start mongod with `--replSet rs0` and run `rs.initiate()` once on a fresh data folder. Against a plain mongod every audited staff action (approving a question, moderation, account deletion) answers 500 with `Transaction numbers are only allowed on a replica set member or mongos`.
- Every backend start in development wipes and reloads the question collections from `backend/questiondata/*.json`. Questions you submitted or approved are gone after a restart; do not restart between steps of one journey.
- A second checkout (another clone or a linked worktree) has no git-ignored files: install its own `node_modules`, and never copy `.env` files into it — set the environment variables instead.
- Backend unit tests run on `mongodb-memory-server`; the first run downloads a mongod unless `MONGOMS_SYSTEM_BINARY` points at a local mongod binary. Without it, suites can time out on the download.
- The target runner `scripts/e2e-local.sh` starts its own backend and `vite preview` on the same ports: stop the dev stack first, keep mongod running.
- Stripe top-ups fail by design (offline guard). Buying power-ups with coins works. Knowledge-mode meme images load from public URLs in the browser, so a screenshot taken offline can show broken images; that is not a defect of your change.
- A lobby left over from an earlier run redirects `/play` into it. Delete leftover lobbies between runs (through the lobby APIs or a fresh seed).
- On a fresh page load of a game screen a "Game Not In Focus" overlay (finding R32) can cover the page until you click `.resume-button`. Specs and capture scripts must dismiss it; it is the known cause of the `VersusKnowledge` spec failing.

## 2. Accounts

All accounts are synthetic, verified, with the email `<username>@example.test`. The repository seeder `backend/scripts/seed-e2e.js` creates them with one shared password, taken from the `E2E_PASSWORD` environment variable. Never write that password into a skill, brief, log or commit; set it in the shell that needs it.

| Account                               | Role                                  | Use it for                                                                                                                                                              |
| ------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `qaplayer1`                           | user, 5000 coins, 10 of each power-up | host of every multiplayer journey (Playwright `USER1`); solo journeys; profile, match history, leaderboard, shop, settings                                              |
| `qaplayer2`                           | user                                  | first guest: join by invite link, versus and co-op second player (`USER2`); second tab/device checks                                                                    |
| `qaplayer3`                           | user                                  | third player: co-op Classic, the join request that the host rejects or approves (`USER3`)                                                                               |
| `qaplayer4`, `qaplayer5`, `qaplayer6` | user                                  | spare players. Use them when two batches run side by side (the repro script `r87` uses only these), so they do not share accounts with the e2e specs                    |
| `qaadmin1`                            | admin                                 | question approval dashboard `/question-request/admin-dashboard`: approve or reject a submitted question                                                                 |
| `qasuper1`                            | superadmin                            | moderation, role changes, bans on Manage User                                                                                                                           |
| `qabanned1`                           | user, chat-banned and game-banned     | ban handling: chat and game entry must be refused with a message. Not created by the repository seeder; create and ban it through the app flows when a journey needs it |
| `qaoutbox1`                           | user                                  | mail flows and a spare in-game account. Created through the real signup and email-verify flow, not by the seeder; recreate it through that flow after a database wipe   |

Journey to account: a 2-player versus or lobby journey needs `qaplayer1` and `qaplayer2`; a 3-player co-op or join-and-reject journey adds `qaplayer3`; question submission as a player is `qaplayer1`, its approval is `qaadmin1`; role or ban actions are `qasuper1`; mail flows (signup verification, password reset, email change, account deletion) read the outbox.

Mail flows: trigger the mail in the app, then read the newest outbox file the mail outbox wrote, or the line `[mail-outbox] link: <url>` in the backend log, and open that link in the browser. For a signup flow use a new throwaway name like `qatmp<something>` with the email `<name>@example.test` so no seeded account is changed.

Credentials for the Playwright specs: `tests/utils/login.js` reads `USER1`..`USER3` and `PASSWORD1`..`PASSWORD3` from the environment, and `ADMIN_USER`/`ADMIN_PASSWORD` for the admin sign-in. Set `USER1=qaplayer1`, `USER2=qaplayer2`, `USER3=qaplayer3` and the three passwords in the shell that runs Playwright. Staff accounts have a second sign-in step; `tests/utils/login.js` generates the six-digit code from the seeded `E2E_STAFF_MFA_SECRET` (a 30-second step, working once per step).

## 3. Workflows (read the matching reference)

| Task                                                                                                            | Read                                      |
| --------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Close a subphase or phase (REQ-007), run the e2e specs, record the result                                       | `references/closure-run.md`               |
| Take screenshots, run the spacing audit, review a UI against the plan guideline GUD-003 and the 1920x1080 shell | `references/screenshots-and-ui-review.md` |
| Run a reproduction script, prove a fix with it, read its result                                                 | `references/repro-evidence.md`            |
| Publish or merge a phase: which check runs in which order                                                       | `references/release-checks.md`            |

Quick local smoke test (about 5 minutes, when the question is only "does it still work"): host-load check, start the stack, seed, readiness checks, log in as `qaplayer1` in a 1920x1080 browser, load Home, Play, Leaderboard and Profile, start one solo Classic game and answer one question, then repeat the page loads at 390x844. Report console errors and failed requests. A smoke test is not a closure run: it never closes a subphase.

**UI evidence.** A UI change is not accepted until it is captured at 1920 by 1080 and 390 by 844 for every touched screen and state (loading, empty, error, disabled, done), including guest and staff views. Record the sticky header's computed values, any sideways scroll, every phone control under 44 by 44 px, and dialog rects, with one findings row per deviation (screen, measured, expected, rule, severity). The capture script and screenshots live under the change's evidence folder, outside the repository, and no screenshot is accepted from a stale build: the capture must name the checkout and commit under test.

## 4. Reporting

Report what you ran (exact commands), the checkout and commit under test, the specs and projects, pass and fail counts per project, wall time, the paths of screenshots and logs, and every failure with its cause. Failures are reported as failures: a failing closure run blocks closure and goes back into the plan's fix loop like a critical review finding. Do not edit a spec, an expected value, `tests/ui-baseline.json` or `tests/phone-known.json` to make a run pass. When the result is ready for review, say which local URLs or screenshots can be opened.

## Boundaries

- Local only: never start the backend without the offline-guard and mail-outbox preloads, never add real service credentials, never point a script at a non-local URL or database.
- The disposable MongoDB `127.0.0.1:27018` is the only database; never use any other connection string.
- Never open, print or copy any `.env` file or any key or token file, and never write the seeded password into a skill, brief, log or commit.
- Keep screenshots, logs and test output out of the repository; no commit, push or pull request without the maintainer's approval.
- One stack at a time; never stop a process you did not start; heavy runs use one Playwright worker, after the host-load check.
- Never edit a spec, an expected value, `tests/ui-baseline.json` or `tests/phone-known.json` to make a run pass; a genuine new baseline entry needs the maintainer's agreement.

## Done when

- The report states the exact commands, the checkout and commit under test, the specs and projects, pass and fail counts per project, wall time, the paths of screenshots and logs, and every failure with its cause.
- Failures are reported as failures and re-enter the plan's fix loop; nothing was edited to turn a red run green.
- The stack was stopped: the runner stopped what it started, and any dev stack process you started was stopped by you.
- Accounts were reseeded after runs that spent coins, power-ups or history.
- A UI change carries captures at 1920 by 1080 and 390 by 844 for every touched screen and state, taken from the checkout under test.
- When the result is ready for review, the report names the local URLs or screenshots that can be opened.
