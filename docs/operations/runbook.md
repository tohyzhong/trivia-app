# Operations runbook

Tasks an operator does outside the code. All commands run from `backend/` with the same environment
variables as the server; [backend/.env.example](../../backend/.env.example) lists them.

## Connect the external services

| Service         | What to set up                                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MongoDB         | A replica set (a MongoDB Atlas cluster is one). `CONNECTION_STRING` ends in `/`; `NODE_ENV` names the database.                                                                             |
| Mail            | A Gmail account with an app password, in `EMAIL_USER` and `EMAIL_PASS`. Sending is capped per address and per day (`backend/utils/mail.js`).                                                |
| Stripe          | A secret key in `STRIPE_SECRET_KEY` and a webhook (below) whose signing secret is `STRIPE_WEBHOOK_SECRET`.                                                                                  |
| Reverse proxies | Set `TRUST_PROXY_HOPS` to the real number in front of the server, `0` for none. Too low lets clients spoof their address past the rate limits; too high makes every player share one limit. |

The game mails its own inquiries and reports to `ADMIN_ADDRESS` in `backend/utils/mail.js`. It is a
constant in that file, not a setting: change it there if you run your own copy.

## Subscribe the Stripe webhook

Point a webhook at `<API address>/api/shop/webhook` and subscribe it to these events:

| Event                                      | Effect                                             |
| ------------------------------------------ | -------------------------------------------------- |
| `checkout.session.completed`               | Credits the bought coins.                          |
| `checkout.session.async_payment_succeeded` | Credits coins paid by a delayed payment method.    |
| `charge.refunded`                          | Takes the coins of a fully refunded purchase back. |
| `charge.dispute.created`                   | Takes the coins of a disputed purchase back.       |

Without the last two, refunded and disputed purchases are never taken back.

**The key decides which payments count.** Live payments are credited only when `STRIPE_SECRET_KEY`
contains `_live_`, and test payments only when it does not. With the wrong kind of key every payment
is logged as `ignored` and no coins are credited, while Stripe shows the delivery as successful. Set
the right key, then resend those events from the Stripe dashboard; a purchase is never credited twice.

**A payment must match a shop price** (`TOP_UP_PRICES` in `backend/utils/validate.js`), or it is
logged with `refund it` and not credited. Change prices only when no checkout is open.

## Create the first superadmin

No script or API call creates one, because only a superadmin can promote another account.

1. Sign up in the app and confirm the email address with the mailed link.
2. Connect `mongosh` to the database the server uses. Its address is `CONNECTION_STRING` followed
   by `NODE_ENV` with nothing between them. On a local setup that is:

   ```bash
   mongosh "mongodb://127.0.0.1:27018/development"
   ```

   Then run:

   ```js
   db.users.updateOne(
     { username: "<username>" },
     { $set: { role: "superadmin" } }
   );
   ```

   You should see `matchedCount: 1`.

3. Sign in again with the password. The account is mailed a link to set up its authenticator app;
   follow it, keep the recovery codes, then sign in with a code.

## Rotate the session key

The signing key is `JWT_SECRET`. To rotate it without signing everyone out:

1. Set `JWT_SECRETS` to a comma-separated list, newest first, for example `JWT_SECRETS=new-key,old-key`,
   and restart the server. New tokens are signed with the first key; tokens signed with any listed key
   are accepted.
2. After the 24-hour token lifetime, and after every staff account has signed in once since the change,
   remove the old key. An account whose authenticator secret is still under a removed key needs the
   reset below.

When `JWT_SECRETS` is unset the list is `[JWT_SECRET]`. Rotating the key also changes the link key
unless `LINK_SECRET` is set (next section).

## Change the link key

Mailed links are signed with `LINK_SECRET`, or with a key derived from the newest session key when it
is unset. Rotating the session key or setting `LINK_SECRET` invalidates every link still in flight.
Account holders request a new one.

## Reset a lost authenticator

For a staff member who lost both the authenticator app and the recovery codes:

```bash
node scripts/reset-mfa.js <username>
```

You should see `Second factor reset for <username>.`

The script removes the second factor and ends every session of the account. The next password sign-in
mails a new enrolment link. It runs outside the server process, so sockets that are already open stay
until they reconnect, and the wrong-code counter in the server's memory clears on its own within
10 minutes.

## Renew security.txt

`frontend/public/.well-known/security.txt` carries an `Expires` date. Move it forward and redeploy the
web app before that date.
