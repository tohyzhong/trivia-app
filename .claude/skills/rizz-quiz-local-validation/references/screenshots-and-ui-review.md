# Screenshots and UI review

The rules and their numbers are in the `rizz-quiz-ui-standard` skill; judge against it. This file says how to measure.

## Viewports

| Project        | Size      | Options                          |
| -------------- | --------- | -------------------------------- |
| `desktop-1080` | 1920x1080 | the reference                    |
| `phone-390`    | 390x844   | `isMobile: true, hasTouch: true` |

The viewports apply to the `page` fixture. A spec that opens its own `browser.newContext` sets its own size, so read `page.viewportSize()` before you trust a screenshot.

## Screens

`tests/screens.spec.js` visits and audits the standard screens (home, play, mode selection, shop, lobby browser, leaderboard, profile, match history, settings, question submission, waiting lobby, admin dashboard). Capture those a change touches, plus every in-game state it changes (question, answered, reveal, score summary).

## Take screenshots

For seeded journeys, write a throwaway spec and run it with `bash scripts/e2e-local.sh --grep <title pattern>`; delete it afterwards. On a development stack, use a throwaway Playwright script under the ignored `test-results/` and an account you signed up. In a spec, sign in with the helpers in `tests/utils/login.js`, wait for the network to be idle and for entrance animations to end, then call `page.screenshot`. Open each image and describe what you see: a screenshot nobody looked at is not evidence. Do not commit screenshots.

## Spacing audit

It runs inside the browser tests (`auditScreen` in `tests/fixtures.js`) and compares with the counts in `tests/ui-baseline.json`:

```bash
bash scripts/e2e-local.sh --grep "screens"
```

The stored counts use Windows fonts, so `UI_AUDIT_SPACING=off` skips the spacing rules on macOS and Linux. There, do the measured review in Part 3 step 3 of `rizz-quiz-ui-standard` for spacing instead; a maintainer on Windows runs the audit before merge.

## Manual alignment review

On the 1920x1080 and 390 px screenshots, measuring with `getBoundingClientRect()`:

1. Spacing scale, card padding, text gaps and section gaps.
2. Column edges: names, answers and numbers share edges; numbers right-aligned.
3. Icons centred on text; same-role elements the same size.
4. Phone: no horizontal scroll, no overlap or clipped control, touch targets at least 44 px.
5. Contrast, focus ring and keyboard order on changed controls.
