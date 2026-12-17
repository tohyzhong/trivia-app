---
name: rizz-quiz-local-validation
description: How to run, check and stop The Rizz Quiz on a local disposable stack, which account to use for which journey, and how to run the end-to-end tests, screenshots and UI review against it. Use this before you run, smoke-test, validate or e2e-test the game locally, run Playwright specs, capture screenshots or run the spacing audit, and whenever a task says "local build", "local stack", "e2e", "smoke test", "desktop 1080", "phone 390" or "qaplayer". Not for unit tests only.
---

# The Rizz Quiz: local validation

Everything runs on one machine against a disposable MongoDB and synthetic accounts. Nothing reaches a deployed service.

## Hard rules

- Local database only, as a one-member replica set. Never point a script at a non-local address. The end-to-end run drops the `e2e` database.
- Never open, print or copy a `.env` file or a key. The end-to-end run needs none.
- Never add real service credentials to a local run.
- The ports are fixed (5173 web, 8080 API). Run one stack at a time, and stop only processes you started.
- Playwright runs with one worker (`playwright.config.js`). Check the machine has spare CPU and memory before a browser run.

## Which stack

| Need                                               | Use                                                                                                                                                                    |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run the browser tests                              | `npm run e2e:core` or `npm run e2e:full`; the runner builds, seeds, starts and stops everything. See [Testing](../../../docs/development/testing.md#end-to-end-tests). |
| Click through the app with accounts you sign up    | A development stack, as in [Getting started](../../../docs/development/getting-started.md).                                                                            |
| Check or screenshot a journey with seeded accounts | A spec, run through the runner: `bash scripts/e2e-local.sh --grep <title pattern>`.                                                                                    |

Readiness: the backend prints `Server is running on port 8080`; `curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/` answers any status (there is no health route), and `000` means down.

Gotchas:

- Against a plain `mongod`, every staff action and account deletion answers 500 with `Transaction numbers are only allowed on a replica set member or mongos`.
- A worktree has no ignored files: install its own dependencies with `npm run setup`.
- Stripe payments fail with placeholder keys. Buying power-ups with coins works.
- Knowledge questions are images from public URLs, so an offline run shows broken images.
- A player still in a lobby from an earlier run is sent back to it from `/play`; leave the lobby first.

## Accounts

Seeded accounts exist only inside an `e2e-local.sh` run; specs use them. Their roles and the password variable are listed in [Testing](../../../docs/development/testing.md#seeded-accounts).

| Journey                                                                      | Accounts                   |
| ---------------------------------------------------------------------------- | -------------------------- |
| Solo play, profile, leaderboard, shop, settings, host of a multiplayer match | `qaplayer1`                |
| First guest: invite link, versus or co-op                                    | `qaplayer2`                |
| Third player: co-op, join requests                                           | `qaplayer3`                |
| A second batch beside the specs                                              | `qaplayer4` to `qaplayer6` |
| Approving questions                                                          | `qaadmin1`                 |
| Role changes and bans                                                        | `qasuper1`                 |

Staff accounts also need a six-digit code from the test secret in `backend/scripts/e2eStaffSecret.js`; `tests/utils/login.js` generates it for specs.

On a development stack, sign up and open the link the mail preload prints.

## References

| Task                                       | Read                                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------------- |
| Validate a change end to end and report it | [references/e2e-run.md](references/e2e-run.md)                                     |
| Screenshots, spacing audit, UI review      | [references/screenshots-and-ui-review.md](references/screenshots-and-ui-review.md) |

Quick smoke test ("does it still work?"): start a stack, sign in, load Home, Play, Leaderboard and Profile at 1920x1080, play one solo Classic question, then repeat the page loads at 390x844. Report console errors and failed requests. A smoke test does not replace the end-to-end run.
