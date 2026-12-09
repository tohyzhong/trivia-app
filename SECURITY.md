# Security

## Sessions

A player signs in with username and password. The server answers with a session cookie and checks that session against the database on every HTTP request except the public endpoints (sign-in, sign-up, logout, the account-recovery and verification links, the contact form and the payment webhook) and when a socket connects. The cookie holds no role, email or ban state, so a demotion or a deleted account applies to the next request. A game ban is checked when a lobby is created, joined or started, not on every in-game request. A socket that is already connected is not checked again until it reconnects, except that a password reset or change, a role change and an account deletion close that user's open sockets at once.

| Setting                     | Value                                                                                                           | Where                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Cookie name                 | `__Host-token` in production (Secure, `Path=/`, no `Domain`, `SameSite=None`), `token` in development and tests | `backend/utils/session.js` |
| Cookie flags                | `HttpOnly`, one shared option set for setting and clearing                                                      | `COOKIE_OPTS`              |
| Token lifetime              | 24 hours, renewed when under 12 hours remain                                                                    | `backend/utils/session.js` |
| Absolute session age        | 7 days from sign-in (`authAt` is carried over on every renewal)                                                 | `MAX_SESSION_AGE`          |
| Algorithm, issuer, audience | `HS256`, `rizzquiz`, `rizzquiz-session`                                                                         | `backend/utils/session.js` |

The 7-day limit is a product choice: a player who stays active signs in again once a week. Change `MAX_SESSION_AGE` to move it.

The token carries only `typ` (always `session`), `sub` (the user's `_id`), `tv` (the account's `tokenVersion`) and `authAt`. A link token (password reset, email verification, change-email, change-password, delete-account) is not a session. It carries the issuer `rizzquiz` and an audience of its own, but it is signed with the link key, has no `typ: "session"` and has the wrong audience, so the session check refuses it.

### Signing out everywhere

`User.tokenVersion` starts at 0. Every session token carries the value current at sign-in, and a token whose value no longer matches is refused. The value rises when:

- the password changes (the change-password link or the reset link),
- the role changes.

A deleted account has no row, so its `sub` finds nothing. A new account with the same username gets a new `_id`, so the old cookie cannot act on it.

`POST /api/auth/logout` only clears the cookie in the browser that calls it. A copy of the cookie stays valid until it expires (24 hours, at most 7 days from sign-in); only a password change or a role change revokes it.

### Key rotation

The signing key is `JWT_SECRET`. To rotate it without signing everyone out, set `JWT_SECRETS` to a comma-separated list, newest first, for example `JWT_SECRETS=new-key,old-key`. New tokens are signed with the first key and tokens signed with any listed key are accepted. Remove the old key from the list once the 24-hour token lifetime has passed. When `JWT_SECRETS` is unset the list is just `[JWT_SECRET]`, so no deploy setting is needed.

### Release note

The first deploy that introduces these sessions signs every player out once: cookies issued before it carry no `typ`, issuer or audience and are refused. Players sign in again.

## Mailed links

Password reset, email verification, change-email, change-password and delete-account links are signed tokens, each valid for one purpose only: a route accepts only the purpose it names (the token's audience). The token travels in the URL fragment (`#token=`), so it stays out of server logs and a link scanner that only fetches the page cannot use it; the page posts it when the user presses the confirm button.

| Purpose           | Lifetime   | Bound to                                                                  | Code                         |
| ----------------- | ---------- | ------------------------------------------------------------------------- | ---------------------------- |
| `reset`           | 10 minutes | the password hash suffix (last 12 characters) and the current email       | `backend/utils/links.js`     |
| `verify`          | 1 hour     | the current email, and the account being unverified                       | `backend/routes/auth.js`     |
| `change-email`    | 1 hour     | the current email and the password hash suffix                            | `backend/routes/settings.js` |
| `change-password` | 1 hour     | the password hash suffix (last 12 characters) and the current email       | `backend/routes/settings.js` |
| `delete-account`  | 1 hour     | the account and its current email (it ends the account, so it works once) | `backend/routes/settings.js` |

A link has no stored state. The write it makes is conditional on the state it was bound to (`findOneAndUpdate` on the stored password hash or email), so a used or outdated link fails by itself and two parallel uses succeed once. Every link except `verify` dies when the account's email changes, so a link only works for the mailbox it was sent to, and a change-email link also dies when the password changes, so a stolen session cannot outlive a reset.

### Link key

Links are signed with `LINK_SECRET` when it is set. Otherwise the key is derived (HKDF-SHA256) from the newest session signing key, so no deploy setting is needed. Rotating the session key, or setting `LINK_SECRET`, invalidates every link still in flight; the owner requests a new one (links live at most 1 hour).

## Account deletion

A delete-account link is refused (409) for the last superadmin: only a superadmin can promote one, so deleting the last would need a database edit to recover. The check deletes first and then looks for a remaining superadmin, restoring the deleted document when none is left, so two superadmins deleting at the same moment cannot both succeed. There is a short window between the delete and the restore in which no superadmin exists. This is accepted: closing it needs a transaction, which needs a replica set, and the end-to-end database is a single node.
