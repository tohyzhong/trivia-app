# Quality gates

What CI checks, and the command that runs the same check on your machine.

## Gates

| Gate                          | Command                                                           | Runs on                                            |
| ----------------------------- | ----------------------------------------------------------------- | -------------------------------------------------- |
| Formatting                    | `npm run format:check` (`npm run format` fixes it)                | every pull request and `main`                      |
| Root lint                     | `npm run lint:root`                                               | every pull request and `main`                      |
| Script tests                  | `npm run test:scripts`                                            | every pull request and `main`                      |
| Types                         | `npm run typecheck` in `frontend` and `backend`                   | every pull request and `main`                      |
| Package lint                  | `npm run lint` in `frontend` and `backend`                        | every pull request and `main`                      |
| Unit tests and coverage       | `npm run test:coverage` in `frontend` and `backend`               | every pull request and `main`; thresholds as below |
| Unused files and dependencies | `npm run knip`                                                    | every pull request and `main`                      |
| Ratchets                      | `node scripts/ratchet-check.mjs main` (fetch `origin/main` first) | pull requests into `main`                          |
| End to end, core journeys     | `npm run e2e:core` ([setup](testing.md#end-to-end-tests))         | pull requests into `main` and `main`               |

`npm run lint` in the repository root runs all three lint configurations. Security scans run from
`.github/workflows/security.yml`; see
[supply-chain checks](../../SECURITY.md#supply-chain-checks).

## Git hook

`npm run setup` installs a `pre-push` hook (`.husky/pre-push`) that runs the frontend and backend unit
tests, so a push takes as long as they do.

## Lint rules

ESLint allows no warnings, and inline `eslint-disable` comments are switched off. Limits on
complexity, file length, function length, nesting depth and parameter count are set in the three
`eslint.config.mjs` files. Test files may have longer functions.

## Coverage

The thresholds in each `vitest.config.ts` sit at the measured value. Raise them when coverage rises.
CI enforces them on pull requests into `main` and on `main`; a pull request into another branch runs
every test and only reports coverage.

## Ratchets

`scripts/ratchet-check.mjs` compares these files with the base branch. They may only improve:

| File                                                    | Refused change                         |
| ------------------------------------------------------- | -------------------------------------- |
| `frontend/vitest.config.ts`, `backend/vitest.config.ts` | a lower or removed coverage threshold  |
| `tests/ui-baseline.json`                                | a new entry, or a higher spacing count |
| `tests/phone-known.json`                                | a new entry                            |

## Install

The root and `frontend` `.npmrc` files set `legacy-peer-deps`, so a plain `npm ci` works in both.
