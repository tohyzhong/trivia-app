# Closure run (REQ-007)

Every subphase and every phase of the project's implementation plan closes only after an end-to-end run against the local build of the branch that holds all its tasks (decision record R47). The run sits beside the other closure gates of the plan (focused tests, lint, review, mutation, security audit); it does not replace them. A failure blocks closure and re-enters the plan, implement, validate, review loop like a critical review finding.

Contents: which run belongs where, the target procedure, what to record.

## Which run belongs where

A subphase built as several parallel branches closes on its joined branch, not on each branch. Running the closure run on every task branch after every fix multiplies its cost and queues every run behind the one local runner.

| When                                    | What runs                                                                                                                                                                                                                                                                                                                                      | Where             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| After a fix on a task branch            | The unit tests of the changed files, and only the browser tests the fix touches, at both sizes (the `desktop-1080` and `phone-390` projects), in the CI-matching Linux container through the project's focused lane tooling (kept outside the repository; see release-checks). Never `scripts/e2e-local.sh` directly: it takes the local ports | The task's branch |
| When a task branch is finished          | The `@core` journeys once, on the final commit, in the container through the lane tooling (see release-checks), so a failure is traced to its branch before the join                                                                                                                                                                           | The task's branch |
| When the subphase's branches are joined | The closure run below, and the Windows-only UI checks (spacing audit, measured review, screenshots; see `screenshots-and-ui-review.md`) for every screen the branches changed, in one pass                                                                                                                                                     | The joined branch |
| When the phase closes                   | The phase roll-up below                                                                                                                                                                                                                                                                                                                        | The phase branch  |

Each task's report lists the screens and states it changed and the selectors of the elements it added, so the joined pass covers them.

On a checkout from before `scripts/e2e-local.sh` existed, run the whole Playwright suite once with 1 worker against the dev stack and label the run "interim", listing what the runner would have added (built bundle, seeded `e2e` database, axe and console-error gates, UI audit). On such a checkout the 6 legacy specs hold 9 tests (`CoopClassic`, `CoopKnowledge`, `LobbyMultiplayer`, `LobbySettings` with 4, `VersusClassic`, `VersusKnowledge`); accounts per spec: `qaplayer1` host in all, `qaplayer2` guest in all but `LobbySettings`, `qaplayer3` in `CoopClassic` and `LobbyMultiplayer`; reseed before every rerun, because the specs spend coins and power-ups. Compare with a baseline, never with memory: older run logs disagree on the last known state (9/9 in one, 8/9 with `VersusKnowledge` blocked by the R32 overlay). If a spec fails, classify it by alternating runs on a clean `main` stack and on the change before you attribute it, say which it was, and reproduce its cause before naming one. (At this HEAD the runner exists, so this interim path is history.)

## The target procedure

The runner owns the servers, so stop the dev stack first (ports 5173 and 8080) but keep mongod on 27018 running. `scripts/e2e-local.sh` runs `vite build`, serves the bundle with `vite preview --port 5173 --strictPort`, drops and seeds the disposable database `e2e` with `backend/scripts/seed-e2e.js`, starts the backend with the offline guard and mail outbox preloaded, runs Playwright with 1 worker in two projects and stops what it started. The projects:

| Project        | Viewport       | Notes                                                                                                       |
| -------------- | -------------- | ----------------------------------------------------------------------------------------------------------- |
| `desktop-1080` | 1920x1080      | the reference                                                                                               |
| `phone-390`    | 390x844, touch | specs that fail here are listed with their finding id in `tests/phone-known.json`; the list may only shrink |

Credentials: the runner and the specs read the account names and passwords from the environment (`USER1`..`USER3`, `PASSWORD1`..`PASSWORD3`; see SKILL.md, Accounts). Set them in the shell; do not read the root `.env`. Staff second-factor codes are generated from the seeded `E2E_STAFF_MFA_SECRET` by `tests/utils/login.js`.

Subphase close, run in this order and stop at the first failure to diagnose it:

1. Host-load check (SKILL.md section 1). Playwright stays at 1 worker.
2. `scripts/e2e-local.sh --core`: the `@core` journeys in both projects, every time. The journeys: sign in and out; solo Classic to the end; solo Knowledge choosing a suggestion; 2-player versus Classic through the reveal and next question; co-op Knowledge round; lobby create, invite-link join, chat and a settings change; a power-up use that lowers the stock by one; profile, match history and leaderboard load; a player's question approved by `qaadmin1`; the shop page loads without a payment call. A journey marked `test.fail` with a finding id is expected to fail until its fixing task flips it.
3. The specs for the functionality the subphase changed (written or updated with its tasks): `scripts/e2e-local.sh --grep <pattern>` (or `--core --grep <pattern>`; check the script's usage text for the exact combination).
4. UI checks on every screen the subphase touched, inside the same run: no `scripts/ui-audit.mjs` finding, no serious or critical axe violation, no console error or failed request beyond the shrink-only baseline `tests/ui-baseline.json`. Add a keyboard path (Tab, Enter, Escape) through each changed control; write it as a spec when none exists.
5. A UI subphase that redesigns a screen must leave that screen with no entries in `tests/ui-baseline.json` (`UI_BASELINE_MODE=update` only removes entries that no longer occur; it never adds, and it needs a run without `--grep`). Then do the manual alignment review of the 1920x1080 and 390 px screenshots (`screenshots-and-ui-review.md`).

Phase close (roll-up): `scripts/e2e-local.sh --full`, the whole suite in both projects with the UI checks on every screen, plus the subphase list above for the phase's last changes.

Never turn a red run green by editing a spec, an expected value or a baseline file. A genuine new baseline entry needs the maintainer's agreement.

## What to record

Fill the closure row of the change's plan row (or pull request description) instead of "Not run". Include:

- checkout and commit under test, date;
- exact commands run;
- spec list and counts per project (`desktop-1080`, `phone-390`), with each failure, its cause and the finding id when it is a known defect;
- UI checks: audit output, axe and console results versus the baseline, keyboard path result;
- wall time and the host-load reading taken before the run;
- paths of logs, screenshots and the audit output (run artifacts live under `E2E_OUT_DIR`, default `test-results/e2e-local`; they are never committed — park longer evidence wherever the project's current practice keeps it, outside the repository);
- what was not run and why.
