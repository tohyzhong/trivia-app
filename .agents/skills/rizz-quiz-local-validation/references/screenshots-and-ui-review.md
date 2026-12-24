# Screenshots and UI review

Contents: viewports, standard screens, the audit and capture scripts, naming and location, spacing audit, manual alignment review.

## Viewports

| Name                    | Size      | Context options                  | Use                                                                                    |
| ----------------------- | --------- | -------------------------------- | -------------------------------------------------------------------------------------- |
| `1080` / `desktop-1080` | 1920x1080 | none                             | the reference (plan guideline GUD-003, decision record R36)                            |
| `phone` / `phone-390`   | 390x844   | `isMobile: true, hasTouch: true` | checked as well; not the reference                                                     |
| `desktop` (legacy)      | 1440x900  | none                             | what the older capture scripts use; existing `ui-desktop-*.png` files are at this size |

Playwright config trap: `projects: [{ use: { ...devices["Desktop Chrome"] } }]` resets the top-level 1920x1080 viewport to 1280x720. Specs that open their own `browser.newContext({ viewport: { width: 1920, height: 1080 } })` are not affected; any test that uses the plain `page` fixture is. The target projects `desktop-1080` and `phone-390` in `playwright.config.js` set the size explicitly. Always read the viewport actually used (`page.viewportSize()`) before you trust a screenshot.

## Standard screens

For every UI closure, capture at least these at 1920x1080 and 390x844 (the plan's slice closure counts 4 screens x 2 viewports = 8 screenshots for the game shell), plus every screen the change touched:

| Name                                                                      | How to reach it                                                                                                                                                                                                              | Account     |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `home`                                                                    | `/` (on phone also `first-load-overlay`, the first thing a visitor sees)                                                                                                                                                     | `qaplayer1` |
| `play-modes`                                                              | `/play`                                                                                                                                                                                                                      | `qaplayer1` |
| `leaderboard`                                                             | `/leaderboard`                                                                                                                                                                                                               | `qaplayer1` |
| `profile`                                                                 | `/profile/qaplayer1`                                                                                                                                                                                                         | `qaplayer1` |
| `settings`                                                                | `/settings`                                                                                                                                                                                                                  | `qaplayer1` |
| `question-submit`                                                         | `/question-request/classic`                                                                                                                                                                                                  | `qaplayer1` |
| `admin-dashboard`                                                         | `/question-request/admin-dashboard`                                                                                                                                                                                          | `qaadmin1`  |
| `classic-lobby`, `classic-question`, `classic-answered`, `classic-reveal` | solo Classic: Play Solo!, first `.submode-select-item`, Ready (`button.ready-button`), Start (`button.start-button`), wait for `.question-display-container`, click first `.option-container`, wait about 9 s for the reveal | `qaplayer1` |
| `knowledge-question`, `knowledge-autocomplete`                            | solo Knowledge (second `.submode-select-item`); type `do` into `input[placeholder="Meme Name"]`                                                                                                                              | `qaplayer2` |

Multiplayer screens (versus, co-op, lobby with 2 or 3 players) need the Playwright specs' flow or several browser contexts (`qaplayer1` host, `qaplayer2` and `qaplayer3` guests via the invite link).

Dismiss the "Game Not In Focus" overlay (`.resume-button`) before every screenshot, or the overlay is what you capture (finding R32; `r32-default.png` shows it).

Auth for scripted browsers: call `POST http://localhost:8080/api/auth/login`, take the `token` cookie, add it to the context for domain `localhost`, and put `{username, ...loginBody, isAuthenticated: true}` into `localStorage["user"]` with `addInitScript`. The capture scripts show this; reuse their helper code rather than driving the login form. Use `waitUntil: "networkidle"` plus a short settle (800 to 1200 ms) before the screenshot.

On a phone width the lobby buttons can be off-screen (a known defect fixed in the phone-layout subphase). The in-game capture script therefore creates and starts the game through the API (`/api/lobby/create`, `updateSettings`, `ready`, `startlobby`; the Knowledge format uses `/api/knowledgelobby`) and opens `/play/<lobbyId>`. Delete leftover lobbies for the account before and after (`cleanupLobbies`).

## The audit and capture scripts

The repository holds the measuring audit: `scripts/ui-audit.mjs`, wired into the browser tests through `auditScreen` in `tests/fixtures.js`.

The ad-hoc capture scripts from earlier reviews — `measure-spacing.mjs`, `capture-ui.mjs`, `capture-ingame.mjs`, `capture.mjs`, `audit-sketches.mjs` — are kept outside the repository (ask the maintainer). What each produces:

| Script                | What it does                                                                                                                                                                                                         | Output                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `measure-spacing.mjs` | 1920x1080, `qaplayer1`: Home, Play, Leaderboard, Profile; per page a histogram of padding, margin and gap values, gaps between adjacent siblings, near-miss left edges (1 to 3 px apart)                             | `ui-1080-<name>.png`, `spacing-1080.json`                                             |
| `capture-ui.mjs`      | 1440x900 and 390x844: the four pages above plus solo Classic (lobby, question, answered, reveal) and solo Knowledge (question, autocomplete); also needs MongoDB for `cleanupLobbies`; uses `qaplayer1`, `qaplayer2` | `ui-<desktop\|phone>-<name>.png`                                                      |
| `capture-ingame.mjs`  | in-game screens through the API at 1440x900 and 390x844; uses `qaoutbox1`                                                                                                                                            | `ui-<desktop\|phone>-<format>-question`, `classic-answered`, `knowledge-autocomplete` |
| `capture.mjs`         | 1440x900 report screens: home, play modes, leaderboard, profile, settings, question submit, solo lobby, admin dashboard                                                                                              | `01-home.png` ... `08-admin-dashboard.png`                                            |

The capture scripts run against the local stack only, resolve the repo from their own location and need Playwright from the repo root `node_modules`. They write their PNGs next to themselves and overwrite files with the same name; copy any `ui-*.png` you want to compare against before you rerun. To get 1920x1080 in-game screenshots, copy `capture-ui.mjs` to `capture-ui-1080.mjs` in the same folder and change `VIEWPORTS.desktop` to `{ width: 1920, height: 1080 }`; name the files `ui-1080-...`. Do not edit the original unless the maintainer asks.

After a capture run reseed the accounts: the capture scripts use the `development` database, which `backend/scripts/seed-e2e.js` does not seed (it seeds `e2e`); the development seeder is kept with the maintainer's local records outside the repository (ask the maintainer). Playing changes coins, power-ups and history.

## Naming and location

- Existing evidence: `ui-<tag>-<screen>.png` with tag `1080`, `desktop` or `phone` (for example `ui-phone-classic-reveal.png`). Keep this scheme.
- Closure screenshots: `ui-<project>-<screen>.png` with `project` = `desktop-1080` or `phone-390`. Screenshots are run artifacts: never write them into the repository or a path that could be committed; park them with the change's other evidence outside the repository.
- Open the images yourself (read the image files) and describe what you see; a screenshot you did not look at is not evidence.

## Spacing audit and alignment review (plan guideline GUD-003)

The standard itself (the rules, their numbers, the calm rule for effects and the acceptance steps) is owned by the `rizz-quiz-ui-standard` skill: load it before any UI review and judge against its text, not against a copy here. This section keeps only how to run the measurements. For orientation: the app has mixed spacing values of 5, 10, 13, 19, 20, 21 and 27 px, which is why older screens carry stored counts.

The audit: `scripts/ui-audit.mjs` runs inside the browser tests through `auditScreen` in `tests/fixtures.js`. It compares with `tests/ui-baseline.json`: a stored count per screen and rule that must not rise; the update mode (`UI_BASELINE_MODE=update`) only lowers and removes. Its stored counts were measured with Windows fonts, so the spacing part is skipped on Linux (`UI_AUDIT_SPACING=off`).

For a quick look outside the browser tests: run `measure-spacing.mjs` and read `spacing-1080.json` per page: values in `hist` off the scale, `gaps` under 16, and every `nearMiss` entry are findings. Copy the existing `spacing-1080.json` aside before you rerun, and compare the two so you can say whether the screen got worse.

Manual alignment review (every UI subphase, on the 1920x1080 and 390 px screenshots), against the accepted game-shell sketch and the accepted sketches (project design records; read the shell's element table):

1. Shell positions at 1920x1080: navbar 80 px high; game frame at x 384, y 128, 1152x888; question card, Score Summary, chat and power-up chips where the table puts them. Measure with `getBoundingClientRect()` in `page.evaluate` and report numbers, not impressions.
2. Spacing scale, card padding, text-to-text gaps and section gaps as above.
3. Column edges: names, answers and numbers share edges; numbers right-aligned.
4. Icons centred on text; same-role elements the same size.
5. Phone (390): no horizontal scroll, no overlap or clipped control, touch targets at least 44 px, navbar collapsed under 768 px.
6. Contrast, focus ring and keyboard order on changed controls.

Report each deviation as a screen, a measured value and the expected value. Report "no issue found" only for what you actually measured or looked at. A screen that a UI subphase redesigns must end with zero audit findings and no baseline entries.
