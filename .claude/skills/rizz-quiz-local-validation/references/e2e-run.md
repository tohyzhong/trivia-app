# Validate a change end to end

## Run

1. Check nothing listens on 5173 or 8080 and MongoDB is up as a replica set.
2. Run `npm run e2e:core`.
3. Run the specs for what the change touches: `bash scripts/e2e-local.sh --grep <title pattern>`.
4. Before a large change lands, run `npm run e2e:full`.
5. When a changed control has no spec, drive it by keyboard (Tab, Enter, Escape) and write the spec.

Specs listed in `tests/phone-known.json` are expected to fail in the `phone-390` project. The list may only shrink.

## When a run fails

- Read `backend.log`, `frontend.log` and the Playwright output under `test-results/e2e-local`.
- Run the same spec on a clean `main` checkout before you blame the change.
- Reproduce the cause before you name it.
- Never edit a spec, an expected value, `tests/ui-baseline.json` or `tests/phone-known.json` to turn a run green.

## What to report

- The commit under test and the exact commands.
- Pass and fail counts per project, with each failure and its cause.
- UI results: audit, accessibility and console findings.
- What was not run, and why.
