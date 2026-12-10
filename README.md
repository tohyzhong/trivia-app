# trivia-app

**Team ID:** `7444`  
**Team Name:** _Sigma Squad_

- Si Wen Xuan, Terry
- Toh Yi Zhong

---

# Development

## 1. Clone the repository

```bash
git clone https://github.com/tohyzhong/trivia-app.git
```

---

## 2. Install required dependencies

```bash
npm run setup
```

---

## 3. Set up `.env` files in the root folder, frontend, and backend subfolders

### Root

```env
USER1 = <Username 1>
PASSWORD1 = <Password for User1>
USER2 = <Username 2>
PASSWORD2 = <Password for User2>
USER3 = <Username 3>
PASSWORD3 = <Password for User3>
```

### Frontend

```env
VITE_API_URL = <Backend API URL> # (Testing: "http://localhost:8080")
```

### Backend

```env
CONNECTION_STRING = <MongoDB Connection String>
JWT_SECRET = <Random string of at least 32 bytes; a shorter one stops the server in development and test, and only logs a warning in production>
FRONTEND_URL = <Link to development frontend URL> # (Testing: "http://localhost:5173")
EMAIL_USER = <Email>
EMAIL_PASS = <App password (16 characters)>
STRIPE_SECRET_KEY = <Stripe Sandbox/Business Secret Key>
STRIPE_WEBHOOK_SECRET = <Stripe Sandbox/Business Webhook Secret>
NODE_ENV = "development"
PORT = 8080
TRUST_PROXY_HOPS = <Optional: number of reverse proxies in front of the server, default 1; 0 when none. Set it to the real count: too low lets clients spoof their IP past the rate limits, too high makes every player share one limit>
```

The Stripe webhook endpoint (`/api/shop/webhook`) must be subscribed to `checkout.session.completed`, `charge.refunded` and `charge.dispute.created`; without the last two, refunded and disputed coin purchases are never taken back.

---

## 4. Run the development server

```bash
npm run dev
```

A new development database starts without questions: `npm run seed` (from `backend/`) loads the question bank, replacing any stored questions.

---

# Testing

## 1. Install Playwright (required for E2E Game Testing)

```bash
npx playwright install
```

---

## 2. Run unit tests for frontend and backend

```bash
npm run test
```

**Alternatively**, to open the Vitest UI:

```bash
npm run test:ui
```

---

## 3. Run the end-to-end tests

MongoDB must run as a replica set, with `mongod` and `mongosh` installed. Create a data folder and
start the server, which keeps this terminal:

```bash
mkdir -p ~/mongo-e2e
mongod --replSet rs0 --port 27018 --dbpath ~/mongo-e2e
```

In a second terminal, initiate the set, once per data folder:

```bash
mongosh --port 27018 --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})'
```

Then run the tests in that terminal:

```bash
export E2E_PASSWORD=<any password; every seeded account gets it>
npm run e2e:core   # only the tests tagged @core
npm run e2e:full   # every spec
```

`scripts/e2e-local.sh` builds the frontend, starts the backend on a freshly seeded disposable
database and runs Playwright in the `desktop-1080` and `phone-390` projects. It needs MongoDB
reachable at `E2E_MONGO_URL` (default `mongodb://127.0.0.1:27018/`). Narrow a run with
`--grep <pattern>` or `--project <name>`, for example
`bash scripts/e2e-local.sh --core --project desktop-1080`. The header of the script lists every option.

Each test fails on console errors, failed requests and serious axe violations that
`tests/ui-baseline.json` does not list, and when a screen has more spacing findings of one rule
than the count recorded there. The spacing audit is measured with Windows fonts; on another
platform set `UI_AUDIT_SPACING=off`, and the axe, console and request checks still run.
`UI_BASELINE_MODE=update` after a full run drops the entries that no longer occur and lowers the
spacing counts that fell.

---

## 4. Quality gates

CI (`.github/workflows/ci.yml`) runs these on every pull request and on pushes to `main` (the
ratchet check on pull requests into `main` only; the coverage thresholds on pull requests into
`main` and on `main`); run
them locally with the same commands.

| Gate                  | Command                                                             |
| --------------------- | ------------------------------------------------------------------- |
| Formatting            | `npm run format:check` (root; `npm run format` fixes it)            |
| Script tests          | `npm run test:scripts` (root)                                       |
| Types                 | `npm run typecheck` in `frontend` and `backend`                     |
| Lint                  | `npm run lint` (root runs both packages)                            |
| Unit tests + coverage | `npm run test:coverage` in `frontend` and `backend`                 |
| Ratchets              | `node scripts/ratchet-check.mjs main` (needs `origin/main` fetched) |

**End to end.** The core end-to-end journeys run in CI on pull requests into `main` and on
pushes to `main`, and locally with `npm run e2e:core`.

**Lint.** ESLint runs with `--max-warnings` set to today's count, so a new warning fails the
build. Known violations of the size, complexity and depth rules are recorded in
`eslint-suppressions.json` of each package; new code gets no such allowance, and inline
`eslint-disable` comments are switched off. A file whose `max-lines` is suppressed has its length
capped in `eslint-length-caps.json` (imported by `eslint.config.mjs`); lower or remove the entry when the file shrinks. When a lint run reports suppressions that no longer occur (you fixed
a violation), shrink the file with `npm run lint:prune` in that package and commit the result.

**Coverage.** The thresholds in each `vitest.config.ts` sit at the measured value. Raise them when
coverage rises; lowering one is refused by the ratchet check. CI enforces them on pull requests into
`main` and on `main`; a pull request into another branch reports coverage without them.

**Ratchets.** `scripts/ratchet-check.mjs` compares `eslint-suppressions.json` (both packages), the
coverage thresholds, `eslint-length-caps.json`, `tests/ui-baseline.json` and `tests/phone-known.json` with the base branch
and fails when any of them grew: a higher suppression count or length cap, a lower threshold, a new baseline
or known-failure entry, or a higher spacing count. Shrinking is always allowed.

**Install.** The root `.npmrc` sets `legacy-peer-deps` (as `frontend/.npmrc` does), so a plain
`npm ci` works in the root and in `frontend`.
