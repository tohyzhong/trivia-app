# Security

## Sessions

A player signs in with username and password. The server answers with a session cookie and checks that session against the database on every HTTP request except the public endpoints (sign-in, sign-up, logout, the account-recovery and verification links, the contact form and the payment webhook) and when a socket connects. The cookie holds no role, email or ban state, so a demotion or a deleted account applies to the next request. A game ban is checked when a lobby is created, joined or started, not on every in-game request. A socket that is already connected is not checked again until it reconnects, except that a password reset or change and an account deletion close that user's open sockets at once.

| Setting                     | Value                                                                                                           | Where                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Cookie name                 | `__Host-token` in production (Secure, `Path=/`, no `Domain`, `SameSite=None`), `token` in development and tests | `backend/utils/session.js` |
| Cookie flags                | `HttpOnly`, one shared option set for setting and clearing                                                      | `COOKIE_OPTS`              |
| Token lifetime              | 24 hours, renewed when under 12 hours remain                                                                    | `backend/utils/session.js` |
| Absolute session age        | 7 days from sign-in (`authAt` is carried over on every renewal)                                                 | `MAX_SESSION_AGE`          |
| Algorithm, issuer, audience | `HS256`, `rizzquiz`, `rizzquiz-session`                                                                         | `backend/utils/session.js` |

The 7-day limit is a product choice: a player who stays active signs in again once a week. Change `MAX_SESSION_AGE` to move it.

The token carries only `typ` (always `session`), `sub` (the user's `_id`), `tv` (the account's `tokenVersion`) and `authAt`.

### Signing out everywhere

`User.tokenVersion` starts at 0. Every session token carries the value current at sign-in, and a token whose value no longer matches is refused. The value rises when:

- the password changes (the change-password link or the reset link).

A deleted account has no row, so its `sub` finds nothing. A new account with the same username gets a new `_id`, so the old cookie cannot act on it.

`POST /api/auth/logout` only clears the cookie in the browser that calls it. A copy of the cookie stays valid until it expires (24 hours, at most 7 days from sign-in); only a password change or a role change revokes it.

### Key rotation

The signing key is `JWT_SECRET`. To rotate it without signing everyone out, set `JWT_SECRETS` to a comma-separated list, newest first, for example `JWT_SECRETS=new-key,old-key`. New tokens are signed with the first key and tokens signed with any listed key are accepted. Remove the old key from the list once the 24-hour token lifetime has passed. When `JWT_SECRETS` is unset the list is just `[JWT_SECRET]`, so no deploy setting is needed.

### Release note

The first deploy that introduces these sessions signs every player out once: cookies issued before it carry no `typ`, issuer or audience and are refused. Players sign in again.
