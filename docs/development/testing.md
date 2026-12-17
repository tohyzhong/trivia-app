# Testing

The commands here are Bash commands. On Windows, run them in Git Bash.

## Unit tests

From the repository root:

```bash
npm run test          # frontend and backend once
npm run test:ui       # the Vitest UI
npm run test:scripts  # the repository scripts
```

Run `npm run test:coverage` inside `frontend` or `backend` for coverage. Backend tests start their own
in-memory MongoDB replica set; the first run downloads it.

## End-to-end tests

`scripts/e2e-local.sh` builds the web app, seeds a disposable database, starts the backend and runs
Playwright in the `desktop-1080` and `phone-390` projects. It needs no `.env` file, and it keeps the
backend from reaching any outside service.

1. Install the browser once:

   ```bash
   npx playwright install chromium
   ```

2. Start MongoDB as a replica set on port 27018, as in
   [Getting started](getting-started.md#2-start-mongodb-as-a-replica-set). `E2E_MONGO_URL` points the
   tests at another local address.
3. Stop anything that listens on ports 5173 and 8080. The script refuses to reuse a running stack.
4. Run:

   ```bash
   export E2E_PASSWORD=<any password>   # every seeded account gets it
   npm run e2e:core                     # only the tests tagged @core
   npm run e2e:full                     # every spec
   ```

Narrow a run with `--grep <pattern>` or `--project <name>`, for example
`bash scripts/e2e-local.sh --core --project desktop-1080`. The header of the script lists every
option. Logs, sent mail and Playwright output go to `test-results/e2e-local`.

### Seeded accounts

The run drops and reseeds the `e2e` database, using `backend/scripts/seed-e2e.js`. These accounts
can be used only while that run's backend is up.

| Account                    | Role                                                                       |
| -------------------------- | -------------------------------------------------------------------------- |
| `qaplayer1` to `qaplayer6` | Player, with coins and power-ups. The first three also have match history. |
| `qaadmin1`                 | Admin                                                                      |
| `qasuper1`                 | Superadmin                                                                 |

The two staff accounts use the public test secret in `backend/scripts/e2eStaffSecret.js` as their
authenticator. It protects nothing: never give it to a real account.

### Running specs against your own stack

`npm run test:pw` (also `test:pw:headed` and `test:pw:ui`) runs Playwright against servers you
started yourself on ports 5173 and 8080. It reads account names and passwords from `USER1` to
`USER3`, `PASSWORD1` to `PASSWORD3`, `ADMIN_USER` and `ADMIN_PASSWORD`, from the environment or a
`.env` file in the repository root. The seeded accounts exist only inside an `e2e-local.sh` run, so
use accounts you signed up. Specs that sign in as staff need the seeded ones: run those through
`e2e-local.sh`.

## What makes a browser test fail

Besides its own assertions, a test fails on:

- a console error, a failed request or a serious accessibility (axe) violation that
  `tests/ui-baseline.json` does not list;
- more spacing findings of one rule on a screen than the count recorded there
  (`scripts/ui-audit.mjs`).

Tests listed in `tests/phone-known.json` are expected to fail in the `phone-390` project.

The spacing counts were measured with Windows fonts. On another platform set `UI_AUDIT_SPACING=off`;
the console, request and accessibility checks still run.

After fixing findings, `UI_BASELINE_MODE=update npm run e2e:full` drops the entries that no longer
occur and lowers the counts that fell. Never add an entry or raise a count to make a run pass.
