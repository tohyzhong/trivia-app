# Security

## Reporting a vulnerability

Report a vulnerability privately through [GitHub security advisories](https://github.com/tohyzhong/trivia-app/security/advisories/new). Do not open a public issue for it. The same address is published in `frontend/public/.well-known/security.txt`.

| Step                                             | Target         |
| ------------------------------------------------ | -------------- |
| Acknowledge the report                           | within 7 days  |
| First assessment and severity                    | within 14 days |
| Fix or mitigation for a high or critical finding | within 90 days |

The reporter is told when the fix ships and is credited in the advisory unless they ask not to be.

## Supply-chain checks

Every pull request runs `npm audit --omit=dev --audit-level=high` and `osv-scanner` on the root, `backend` and `frontend` lockfiles, `gitleaks` on the history, and CodeQL on the JavaScript and TypeScript sources (`.github/workflows/security.yml`). Dependabot opens weekly update pull requests for the three lockfiles and the GitHub Actions. What the scans leave out is listed with its reason in `security.yml` and `.github/codeql/codeql-config.yml`.

## Sessions

A player signs in with username and password. The server answers with a session cookie and checks that session against the database on every HTTP request except the public endpoints (sign-in, sign-up, logout, the second-factor steps, the account-recovery and verification links, the contact form, the payment webhook and `GET /api/auth/me`, which answers a visitor with no cookie as a guest and ends a dead session with 401) and when a socket connects. The cookie holds no role, email or ban state, so a demotion or a deleted account applies to the next request. A game ban is checked when a lobby is created, joined or started, not on every in-game request; setting one also ends the player's sessions and takes them out of every lobby they are in. A socket that is already connected is not checked again until it reconnects, except that a password reset or change, a role change, a game ban or chat ban, an email change and an account deletion close that user's open sockets at once. That closing reaches the sockets of this server process only: the game runs as one instance, and a second instance would need a shared Socket.IO adapter first.

| Setting                     | Value                                                                                                           | Where                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Cookie name                 | `__Host-token` in production (Secure, `Path=/`, no `Domain`, `SameSite=None`), `token` in development and tests | `backend/utils/session.js` |
| Cookie flags                | `HttpOnly`, one shared option set for setting and clearing                                                      | `COOKIE_OPTS`              |
| Token lifetime              | 24 hours, renewed when under 12 hours remain                                                                    | `backend/utils/session.js` |
| Absolute session age        | 7 days from sign-in (`authAt` is carried over on every renewal)                                                 | `MAX_SESSION_AGE`          |
| Algorithm, issuer, audience | `HS256`, `rizzquiz`, `rizzquiz-session`                                                                         | `backend/utils/session.js` |

The 7-day limit is a product choice: a player who stays active signs in again once a week. Change `MAX_SESSION_AGE` to move it.

The token carries only `typ` (always `session`), `sub` (the user's `_id`), `tv` (the account's `tokenVersion`) and `authAt`, plus `amr` (`["pwd", "mfa"]`) on a session that went through the second factor below; a staff session without it is refused. A link token (password reset, email verification, change-email, change-password, delete-account) is not a session. It carries the issuer `rizzquiz` and an audience of its own, but it is signed with the link key, has no `typ: "session"` and has the wrong audience, so the session check refuses it.

### Signing out everywhere

`User.tokenVersion` starts at 0. Every session token carries the value current at sign-in, and a token whose value no longer matches is refused. The value rises when:

- the password changes (the change-password link or the reset link),
- the role changes,
- a game ban or a chat ban is set (lifting one does not),
- the email address changes (the change-email link).

A deleted account has no row, so its `sub` finds nothing. A new account with the same username gets a new `_id`, so the old cookie cannot act on it.

`POST /api/auth/logout` only clears the cookie in the browser that calls it. A copy of the cookie stays valid until it expires (24 hours, at most 7 days from sign-in); only one of the changes above revokes it.

### Key rotation

The signing key is `JWT_SECRET`. To rotate it without signing everyone out, set `JWT_SECRETS` to a comma-separated list, newest first, for example `JWT_SECRETS=new-key,old-key`. New tokens are signed with the first key and tokens signed with any listed key are accepted. Remove the old key from the list once the 24-hour token lifetime has passed. When `JWT_SECRETS` is unset the list is just `[JWT_SECRET]`, so no deploy setting is needed.

### Release note

The first deploy that introduces these sessions signs every player out once: cookies issued before it carry no `typ`, issuer or audience and are refused. Players sign in again.

The deploy that introduces the staff second factor signs every admin and superadmin out once more: their older cookies carry no `amr`, so the next request answers 401 and the app signs them out. Each signs in again with a password and, after enrolling, a code. Player sessions are untouched.

## Staff second factor

Every account whose role is not `user` signs in with its password and a time-based one-time code from an authenticator app (RFC 6238: HMAC-SHA-1, 6 digits, 30-second steps), so a stolen staff password alone cannot approve questions, change roles or ban players. Player accounts are not asked for a code. There is no setting or flag that skips it, in any environment.

| Step           | Route                         | What happens                                                                                                                                                                                                   |
| -------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password       | `POST /api/auth/login`        | A correct staff password sets no session. With a confirmed second factor it answers `{ "mfa": "code" }` and sets the pre-auth cookie; without one it mails an enrolment link and answers `{ "mfa": "enrol" }`. |
| Code           | `POST /api/mfa/verify`        | The pre-auth cookie and a code (or a recovery code) become the session cookie.                                                                                                                                 |
| Enrolment link | `POST /api/mfa/enrol/link`    | The mailed link becomes an enrolment cookie.                                                                                                                                                                   |
| Secret         | `POST /api/mfa/enrol`         | Shows a new secret and its `otpauth://` address as text (no QR code library); it counts only once confirmed.                                                                                                   |
| Confirm        | `POST /api/mfa/enrol/confirm` | A code from that secret turns the second factor on and shows 10 recovery codes, once. Enrolment issues no session.                                                                                             |

The pre-auth and enrolment cookies (`mfa`, `__Host-mfa` in production) are signed with the session key but have their own audience and `typ` (`mfa-pending` for 5 minutes, `mfa-enrol` for 30 minutes), so they are never a session and only `/api/mfa/*` reads them. The pre-auth token works once: the account stores the id of the sign-in it waits on, a newer password step replaces it, and the first successful code removes it. A staff account without a confirmed second factor is never enrolled on its password alone: the enrolment link (purpose `mfa-enrol`, 30 minutes, at most 3 an hour) goes to the account's confirmed address, is bound to the password hash suffix and the email like the other links, and is refused once a second factor is confirmed, so a link can never replace one.

| Rule           | Value                                                                                                                                                                                                                                                                                                                 | Where                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Clock drift    | A code is accepted one step either side of now.                                                                                                                                                                                                                                                                       | `matchStep`, `backend/utils/mfaCrypto.js`   |
| Replay         | The time step of the last accepted code is stored (`mfa.lastStep`); a code of that step or an older one is refused with its own message ("already used, wait for the next one") and is not counted as a wrong code. The write is conditional, so two requests with one code succeed once.                             | `spendCode`, `backend/utils/mfa.js`         |
| Wrong codes    | 5 per account in 10 minutes, then 429 for every further attempt, a correct code included. Counted across sign-ins, enrolment and the actions below. The counter is held in memory per server instance and starts again on a restart or deploy: one instance is the stated precondition (the other limits share this). | `spendCode`                                 |
| Per address    | The four `/api/mfa/*` routes share 20 calls per 15 minutes per client address, so one address cannot spread guesses over many staff accounts.                                                                                                                                                                         | `limits.mfaByIp`, `backend/utils/limits.js` |
| Unreadable key | A secret whose key was dropped from `JWT_SECRETS` (and is not `MFA_KEY`) cannot be checked: recovery codes still work, an authenticator code is answered with one clear message and is not counted, and the log names the account.                                                                                    | `readSecret`                                |
| Secret at rest | AES-256-GCM, key derived with HKDF-SHA256 from `MFA_KEY` when set, else the newest `JWT_SECRETS` entry; stored as `kid.iv.tag.data`. The query layer never returns it (`select: false`).                                                                                                                              | `backend/utils/mfaCrypto.js`                |
| Recovery codes | 10 of 16 characters (80 bits), stored as SHA-256 hashes, each works once and is typed in place of a code.                                                                                                                                                                                                             | `newRecoveryCodes`                          |
| Risky actions  | Role changes, game bans, chat bans and lifting either need a fresh code in the request body (`mfaCode`), one use per step. A refused action (for example a role you may not grant) still costs the code.                                                                                                              | `requireFreshCode`, `routes/profile.js`     |

`kid` is derived from the key itself, not its position in the list, so rotating `JWT_SECRETS` keeps older secrets readable while the old key stays listed, and a secret under an older key is re-encrypted under the newest one at its next successful code. Remove an old key from the list only after every staff account has signed in once since the rotation; an account whose key is gone needs a reset.

### Lost authenticator

A staff member who lost both the app and the recovery codes is reset by someone with database access, from `backend/`: `node scripts/reset-mfa.js <username>`. It removes the second factor and raises the account's token version, so every session cookie of the account is refused on its next request; at the next password sign-in the account is mailed a fresh enrolment link. The script runs outside the server process, so it cannot close sockets that are already open (they end when the connection drops or reconnects), and it does not touch the attempt counters held in the running server's memory (they clear within 10 minutes).

## Mailed links

Password reset, email verification, change-email, change-password and delete-account links are signed tokens, each valid for one purpose only: a route accepts only the purpose it names (the token's audience). The token travels in the URL fragment (`#token=`), so it stays out of server logs and a link scanner that only fetches the page cannot use it; the page posts it when the user presses the confirm button.

| Purpose           | Lifetime   | Bound to                                                                    | Code                                  |
| ----------------- | ---------- | --------------------------------------------------------------------------- | ------------------------------------- |
| `reset`           | 10 minutes | the password hash suffix (last 12 characters) and the current email         | `backend/utils/links.js`              |
| `verify`          | 1 hour     | the current email, and the account being unverified                         | `backend/routes/auth/verification.js` |
| `change-email`    | 1 hour     | the current email and the password hash suffix                              | `backend/routes/settings.js`          |
| `change-password` | 1 hour     | the password hash suffix (last 12 characters) and the current email         | `backend/routes/settings.js`          |
| `delete-account`  | 1 hour     | the account and its current email (it ends the account, so it works once)   | `backend/routes/settings.js`          |
| `mfa-enrol`       | 30 minutes | the password hash suffix, the current email, and no confirmed second factor | `backend/utils/mfa.js`                |

A link has no stored state. The write it makes is conditional on the state it was bound to (`findOneAndUpdate` on the stored password hash or email), so a used or outdated link fails by itself and two parallel uses succeed once. Every link except `verify` dies when the account's email changes, so a link only works for the mailbox it was sent to, and a change-email link also dies when the password changes, so a stolen session cannot outlive a reset.

### Link key

Links are signed with `LINK_SECRET` when it is set. Otherwise the key is derived (HKDF-SHA256) from the newest session signing key, so no deploy setting is needed. Rotating the session key, or setting `LINK_SECRET`, invalidates every link still in flight; the owner requests a new one (links live at most 1 hour).

## Account deletion

A delete-account link is refused (409) for the last superadmin: only a superadmin can promote one, so deleting the last would need a database edit to recover. The check runs inside the deletion's transaction, which also holds its audit row: it first writes one shared guard document, so two superadmins deleting (or demoting) each other at the same moment conflict, and the retry sees the other's result and is refused. A refused deletion or demotion writes nothing. This needs a replica set (Atlas, and the in-memory one the tests use).
