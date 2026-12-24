# Reproduction scripts and evidence

The review of the game produced local reproduction scripts for its findings. They are the "does the defect exist" oracle: a fix is proven when its script flips from `REPRODUCED` to `NOT REPRODUCED`.

Contents: where they are, how to run one, how to read the result, proving a fix, cautions.

## Where they are

The reproduction scripts are kept with the project's findings register, outside the repository (ask the maintainer for the current copies): `lib.mjs` (shared helpers), `rNN-<topic>.mjs` (one script per finding group, about 40 files), `rNN.out` (the recorded output of the last run), and screenshots `rNN-*.png`. `p01-chat-profanity-filter.mjs` is different: it needs the frontend's `obscenity` package, so copy it into `frontend/`, run it there with `node`, delete the copy. The register that maps finding ids to rows is the findings register (it holds the root causes and, per finding, which `.out` shows it).

`lib.mjs` exports `login(username)`, `api(method, path, {cookie, body})`, `socket(cookie)`, `waitFor(socket, event, ms)`, `db()` (connection to `mongodb://127.0.0.1:27018/development`), `latestEmailTo(address)`, `cleanupLobbies(conn, usernames)` and `verdict(id, reproduced, detail)`. The helpers refuse any API that is not localhost or 127.0.0.1. `login()` uses the seeded password by default, so scripts need no credential from you.

## Run one

Start the stack and seed it (SKILL.md section 1), then from the repo root:

```bash
node <path to the scripts>/r05-submit-integrity.mjs | tee <scratch path>/r05.out
```

Some scripts take ids to run a subset (`r87-sync-multidevice.mjs K1a N3`; read the header comment). Scripts that drive a browser (`r32`, `r33`, `r35`, `r39`, `r41`, `r49`, `r60`, `r74`, `r81`, `r84a`, `r87`, `r88a`, `r88b`) need the frontend on `localhost:5173` too and write PNGs next to themselves. Write your output into a scratch path, not over the recorded `rNN.out` files, unless the maintainer asks for a refresh.

Accounts: most scripts use `qaplayer1` to `qaplayer3` (also `qaadmin1`, `qasuper1`); `r87` uses only `qaplayer4` to `qaplayer6`; some create throwaway `qatmp*` accounts. They do not run safely at the same time as the e2e specs on the same accounts: run them one after the other, or give a parallel batch the spare accounts.

## Read the result

Each check prints one line `REPRODUCED <id>: <detail>` or `NOT REPRODUCED <id>: <detail>`.

- `REPRODUCED`: the defect is still present in the build under test.
- `NOT REPRODUCED`: the defect did not show. After a fix this is the pass. Before a fix it means the finding does not occur at that point (the recorded `.out` files contain a few such lines, for example R34 and R36, where the app redirects to login).
- The detail text carries the evidence (HTTP status, counts, URL). Read it. A script can print `NOT REPRODUCED` because the route, field or event it calls changed shape (a 404, a renamed field) and not because the defect is fixed. A real pass shows the expected new behaviour in the detail (for example the status the fix returns), and the same script on the unfixed build still prints `REPRODUCED`.
- A thrown error or a timeout is neither: it means the script could not run (stack down, accounts not seeded, leftover lobby). Fix the setup and rerun.

## Prove a fix

1. Run the script on the unfixed build (or read its recorded `.out`) and confirm `REPRODUCED` with the detail you expect.
2. Run it on the build with the fix: `NOT REPRODUCED`, with a detail that shows the intended behaviour.
3. Put both outputs (or the line pairs) into the change's plan row or pull request description, under the reproduction-scripts entry. The change's plan row names the finding ids to flip.
4. If the API contract changed on purpose (a new route or response shape), update the script's call, not the verdict logic, keep its old expectation visible in the detail, and say so in the report. Do not change a script just to make it print `NOT REPRODUCED`.

## Cautions

- Scripts change data: lobbies, chat, scores, coins, accounts, flags. Reseed the `development` database afterwards: `backend/scripts/seed-e2e.js` only seeds the `e2e` database, and the development seeder is kept with the maintainer's local records outside the repository (ask the maintainer).
- Never run them against anything but the local stack. Do not add a remote base URL.
- Mail-based scripts (for example `r14`, `r16`, `r21`, `r27`, `r35`, `r44`, `r62`, `r85a`, `r89`; grep `latestEmailTo` for the full list) read the mail outbox files; the outbox needs the backend started with the mail-outbox preload (`scripts/e2e-local.sh` does this; see SKILL.md for a manual start).
- Screenshots from repro scripts are evidence of one run; do not treat them as the UI baseline.
