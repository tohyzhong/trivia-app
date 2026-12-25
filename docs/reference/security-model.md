# Security model

How the game protects accounts and staff actions. To report a vulnerability, and for the
supply-chain checks, see [SECURITY.md](../../SECURITY.md). For key rotation and account recovery steps, see the
[operations runbook](../operations/runbook.md).

## Sessions

A player signs in with username and password. The server answers with a session cookie. It checks that session against the database on a socket connect and on every HTTP request except these public endpoints:

- sign-in, sign-up and logout
- the second-factor steps
- the account-recovery and verification links
- the contact form and the payment webhook
- `POST /api/auth/guest`, which starts a [guest session](#guest-sessions)
- `GET /api/auth/me`, which answers a visitor with no cookie as a guest and ends a dead session with 401

The cookie holds no role, email or ban state, so a demotion or a deleted account applies to the next request.

The signed token is stored AES-256-GCM encrypted (`kid.iv.tag.data`, key derived with HKDF-SHA256 from `COOKIE_ENCRYPTION_KEY` when set, else the newest `JWT_SECRETS` entry; `backend/utils/cookieCrypto.js`), so a copied cookie value does not reveal the token. The server decrypts before verifying the signature. Session, guest and second-factor step cookies all use the same sealing.

## CSRF

Cookie-authenticated writes need a CSRF token as well as an allowed origin. Safe requests issue a random per-client token in a readable `csrfToken` cookie (or `GET /api/csrf-token` hands it out); every unsafe request must echo it in the `x-csrf-token` header, compared timing-safely. The origin allowlist (`requireAllowedOrigin`) and the JSON-body rule run first and stay as a second layer; the Stripe webhook is signed, not cookie-authenticated, and is exempt. Socket handshakes check origin and the session, not a CSRF token.

A game ban is checked when a lobby is created, joined or started, not on every in-game request. Setting one also ends the player's sessions and takes them out of every lobby they are in.

A socket that is already connected is not checked again until it reconnects. These events close that user's open sockets at once:

- a password reset or change
- a role change
- a game ban or chat ban
- an email change
- an account deletion

The closing reaches the sockets of this server process only. The game runs as one instance ([why](../operations/deploy.md#run-one-server-instance)).

| Setting                     | Value                                                                                                           | Where                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Cookie name                 | `__Host-token` in production (Secure, `Path=/`, no `Domain`, `SameSite=None`), `token` in development and tests | `backend/utils/session.js` |
| Cookie flags                | `HttpOnly`, one shared option set for setting and clearing                                                      | `COOKIE_OPTS`              |
| Token lifetime              | 24 hours, renewed when under 12 hours remain                                                                    | `backend/utils/session.js` |
| Absolute session age        | 7 days from sign-in (`authAt` is carried over on every renewal)                                                 | `MAX_SESSION_AGE`          |
| Algorithm, issuer, audience | `HS256`, `rizzquiz`, `rizzquiz-session`                                                                         | `backend/utils/session.js` |

The 7-day limit is a product choice: a player who stays active signs in again once a week. Change `MAX_SESSION_AGE` to move it.

An account session token carries only `typ` (`session`), `sub` (the user's `_id`), `tv` (the account's `tokenVersion`) and `authAt`. A session that went through the second factor below also carries `amr` (`["pwd", "mfa"]`); a staff session without it is refused.

A link token (password reset, email verification, change-email, change-password, delete-account) is not a session:

- It carries the issuer `rizzquiz` and an audience of its own.
- It is signed with the link key and has no `typ: "session"`, so the session check refuses it.

### Guest sessions

A visitor with no account can play as a guest. A guest session:

- lasts 2 hours and is never renewed
- is a signed token that is not checked against the database, so it cannot be revoked
- reaches only the solo game routes, the daily puzzle routes (not the archive) and the socket
- is limited per client address to 5 guest sessions and 20 guest lobbies an hour

### Signing out everywhere

`User.tokenVersion` starts at 0. Every session token carries the value current at sign-in, and a token whose value no longer matches is refused. The value rises when:

- the password changes (the change-password link or the reset link),
- the role changes,
- a game ban or a chat ban is set (lifting one does not),
- the email address changes (the change-email link).

A deleted account has no row, so its `sub` finds nothing. A new account with the same username gets a new `_id`, so the old cookie cannot act on it.

`POST /api/auth/logout` only clears the cookie in the browser that calls it. A copy of the cookie stays valid until it expires (24 hours, at most 7 days from sign-in); only one of the changes above revokes it.

## Staff second factor

Every account whose role is not `user` signs in with its password and a time-based one-time code from an authenticator app (RFC 6238: HMAC-SHA-1, 6 digits, 30-second steps), so a stolen staff password alone cannot approve questions, change roles or ban players. Player accounts are not asked for a code. There is no setting or flag that skips it, in any environment.

| Step           | Route                         | What happens                                                                                                                                                                                                   |
| -------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password       | `POST /api/auth/login`        | A correct staff password sets no session. With a confirmed second factor it answers `{ "mfa": "code" }` and sets the pre-auth cookie; without one it mails an enrolment link and answers `{ "mfa": "enrol" }`. |
| Code           | `POST /api/mfa/verify`        | The pre-auth cookie and a code (or a recovery code) become the session cookie.                                                                                                                                 |
| Enrolment link | `POST /api/mfa/enrol/link`    | The mailed link becomes an enrolment cookie.                                                                                                                                                                   |
| Secret         | `POST /api/mfa/enrol`         | Shows a new secret and its `otpauth://` address as text (no QR code library); it counts only once confirmed.                                                                                                   |
| Confirm        | `POST /api/mfa/enrol/confirm` | A code from that secret turns the second factor on and shows 10 recovery codes, once. Enrolment issues no session.                                                                                             |

The pre-auth and enrolment cookies (`mfa`, `__Host-mfa` in production) are signed with the session key but have their own audience and `typ`. They are never a session, and only `/api/mfa/*` reads them.

- `mfa-pending` lasts 5 minutes and `mfa-enrol` 30 minutes (`MFA_TTL` in `backend/utils/session.js`).
- The pre-auth token works once: the account stores the id of the sign-in it waits on, a newer password step replaces it, and the first successful code removes it.
- A staff account without a confirmed second factor is never enrolled on its password alone.
- The enrolment link (purpose `mfa-enrol`, 30 minutes, at most 3 an hour; owned by `backend/utils/links.js` and `backend/routes/mfa.js`) goes to the account's confirmed address. It is bound to the password hash suffix and the email like the other links.
- The link is refused once a second factor is confirmed, so a link can never replace one.

| Rule           | Value                                                                                                                                                                                                                                                                                                                     | Where                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Clock drift    | A code is accepted one step either side of now.                                                                                                                                                                                                                                                                           | `matchStep`, `backend/utils/mfaCrypto.js`   |
| Replay         | The time step of the last accepted code is stored (`mfa.lastStep`); a code of that step or an older one is refused with its own message ("already used, wait for the next one") and is not counted as a wrong code. The write is conditional, so two requests with one code succeed once.                                 | `spendCode`, `backend/utils/mfa.js`         |
| Wrong codes    | 5 per account in 10 minutes, then 429 for every further attempt, a correct code included. Counted across sign-ins, enrolment and the actions below. The counter is held in memory and starts again on a restart or deploy; the other limits share this ([one instance](../operations/deploy.md#run-one-server-instance)). | `spendCode`                                 |
| Per address    | The four `/api/mfa/*` routes share 20 calls per 15 minutes per client address, so one address cannot spread guesses over many staff accounts.                                                                                                                                                                             | `limits.mfaByIp`, `backend/utils/limits.js` |
| Unreadable key | A secret whose key was dropped from `JWT_SECRETS` (and is not `MFA_KEY`) cannot be checked: recovery codes still work, an authenticator code is answered with one clear message and is not counted, and the log names the account.                                                                                        | `readSecret`                                |
| Secret at rest | AES-256-GCM, key derived with HKDF-SHA256 from `MFA_KEY` when set, else the newest `JWT_SECRETS` entry; stored as `kid.iv.tag.data`. The query layer never returns it (`select: false`).                                                                                                                                  | `backend/utils/mfaCrypto.js`                |
| Recovery codes | 10 of 16 characters (80 bits), stored as SHA-256 hashes, each works once and is typed in place of a code.                                                                                                                                                                                                                 | `newRecoveryCodes`                          |
| Risky actions  | Role changes, game bans, chat bans and lifting either need a fresh code in the request body (`mfaCode`), one use per step. A refused action (for example a role you may not grant) still costs the code.                                                                                                                  | `requireFreshCode`, `routes/profile.js`     |

`kid` is derived from the key itself, not its position in the list, so rotating `JWT_SECRETS` keeps older secrets readable while the old key stays listed, and a secret under an older key is re-encrypted under the newest one at its next successful code. Remove an old key from the list only after every staff account has signed in once since the rotation; an account whose key is gone needs a reset.

## Mailed links

Password reset, email verification, change-email, change-password and delete-account links are signed tokens, each valid for one purpose only: a route accepts only the purpose it names (the token's audience).

- The token travels in the URL fragment (`#token=`), so it stays out of server logs.
- A link scanner that only fetches the page cannot use it; the page posts it when the user presses the confirm button.

| Purpose           | Lifetime   | Bound to                                                                    | Code                                  |
| ----------------- | ---------- | --------------------------------------------------------------------------- | ------------------------------------- |
| `reset`           | 10 minutes | the password hash suffix (last 12 characters) and the current email         | `backend/utils/links.js`              |
| `verify`          | 1 hour     | the current email, and the account being unverified                         | `backend/routes/auth/verification.js` |
| `change-email`    | 1 hour     | the current email and the password hash suffix                              | `backend/routes/settings.js`          |
| `change-password` | 1 hour     | the password hash suffix (last 12 characters) and the current email         | `backend/routes/settings.js`          |
| `delete-account`  | 1 hour     | the account and its current email (it ends the account, so it works once)   | `backend/routes/settings.js`          |
| `mfa-enrol`       | 30 minutes | the password hash suffix, the current email, and no confirmed second factor | `backend/utils/mfa.js`                |

A link has no stored state. Its write is conditional on the state it was bound to (`findOneAndUpdate` on the stored password hash or email), so a used or outdated link fails by itself and two parallel uses succeed once.

- Every link except `verify` dies when the account's email changes, so a link only works for the mailbox it was sent to.
- A change-email link also dies when the password changes, so a stolen session cannot outlive a reset.

Links are signed with a key of their own; see
[Change the link key](../operations/runbook.md#change-the-link-key).

## Account deletion

A delete-account link is refused (409) for the last superadmin. Only a superadmin can promote one, so deleting the last would need a database edit to recover.

- The check runs inside the deletion's transaction, which also holds its audit row.
- It first writes one shared guard document, so two superadmins deleting (or demoting) each other at the same moment conflict. The retry sees the other's result and is refused.
- A refused deletion or demotion writes nothing.
- It needs a replica set (Atlas, and the in-memory one the tests use).
