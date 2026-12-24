# Upgrade an existing installation

One-time steps for a database that already holds accounts from an earlier version of the server.
A new installation skips this page: follow [Deploy](deploy.md).

**Do you need it?** Yes, if your database has accounts and `db.users.getIndexes()` lists no index
named `username_ci` (step 1 shows how to connect).

An existing index does not mean step 6 is done: after the deploy, always run its `--dry-run`. A
count above 0 means the merge is still due.

## Prerequisites

- **`mongosh`** installed ([download](https://www.mongodb.com/try/download/shell)).
- **Node.js** at the version in the `engines` field of
  [frontend/package.json](../../frontend/package.json).
- **Network access** from your machine to the database. With MongoDB Atlas, add your address to the
  project's IP access list.
- **A backup** you know how to restore. This repository has no restore guide: use your database
  provider's.

## What players notice

- **Everyone is signed out once** and signs in again.
- **Pages opened before the deploy** stop working until they are reloaded.
- **Running matches end without a payout.** The lobby chat says
  `This match was interrupted by an update.`
- **Links mailed before the deploy** stop working. Account holders request new ones.
- **A password longer than 128 characters** no longer signs in. The player resets it.

## Before you deploy

### 1. Connect to the live database

Take a database backup first (for example an Atlas snapshot or `mongodump`).

In a Bash terminal (Git Bash on Windows), from the repository root:

```bash
cd backend
npm ci --omit=dev
export NODE_ENV=production
read -rs CONNECTION_STRING && export CONNECTION_STRING   # paste it, then press Enter
mongosh "mongodb+srv://<host>/$NODE_ENV" --username "<database user>"
```

`CONNECTION_STRING` is the server's value: it ends in `/` and has no `?options`, because the scripts
append `NODE_ENV` to it as the database name. The `node` scripts read it from the variable.
`mongosh` is given the same address without the password and asks for the password itself, so the
password never appears in the process list. Use the same `NODE_ENV` as the server. In `mongosh`,
`db.users.countDocuments()` must show the number of accounts you expect.

> **Set both variables.** Without `NODE_ENV`, the scripts below open a database named `undefined`.
> It is empty, so they report success without having checked anything. They also read `backend/.env`
> for any variable the terminal does not set.

Run the `node` commands on this page in this terminal (leave `mongosh` with `exit`, or use a second
terminal set up the same way). Run the JavaScript blocks in `mongosh`. A script that prints nothing
at all did not run: start it from the folder's real path, not through a link or junction.

### 2. Resolve names and emails that differ only in letter case

```bash
node scripts/check-case-duplicates.js
```

You should see `0 case-duplicate group(s) found`. The script only reads.

If it lists groups such as `users.username: "Sam", "sam"`, resolve every one **before** you deploy.
Otherwise the server cannot build its case-insensitive unique index. It only logs
`Index build failed` and runs on, accepting look-alike accounts.

Decide with the owners which account keeps the name or address. Then, in `mongosh`:

- **An email (`users.email`):** give the other account a different address, in lower case.

  ```js
  db.users.updateOne(
    { username: "<username>" },
    { $set: { email: "<new address>" } }
  );
  ```

- **A username (`users.username`, usually with `profiles.username`):** rename the other account
  everywhere its name is stored. The new name is 5 to 16 letters and digits, unused in any letter
  case; tell the owner. Rename only while nobody is playing: the lobby check below can race with a
  live server. Set the two names first:

  ```js
  var from = "<current name>";
  var to = "<new name>";
  db.lobbies.countDocuments({
    $or: [
      { host: from },
      { [`players.${from}`]: { $exists: true } },
      { [`joinRequests.${from}`]: { $exists: true } }
    ]
  });
  ```

  Go on only when the count is `0`. Otherwise the player leaves the lobby first. Then:

  ```js
  db.users.updateOne({ username: from }, { $set: { username: to } });
  db.profiles.updateOne({ username: from }, { $set: { username: to } });
  db.friends.updateMany({ from: from }, { $set: { from: to } });
  db.friends.updateMany({ to: from }, { $set: { to: to } });
  db.profiles.updateMany(
    { [`reports.${from}`]: { $exists: true } },
    { $rename: { [`reports.${from}`]: `reports.${to}` } }
  );
  db.classicquestions.updateMany({ createdBy: from }, [
    {
      $set: {
        createdBy: to,
        question: {
          $replaceOne: {
            input: "$question",
            find: `[Contributed by ${from}] `,
            replacement: `[Contributed by ${to}] `
          }
        }
      }
    }
  ]);
  db.knowledgequestions.updateMany(
    { createdBy: from },
    { $set: { createdBy: to } }
  );
  ```

  The old name stays in three places: the audit log (`actor` and `target`), the match history
  summaries (in every profile that played the match, the renamed one included), and lobby chat lines.
  To undo a rename, set `from` to the new name and `to` to the old name, then run both blocks again.

- **Only `profiles.username`, with no matching account:** one profile is left over from a removed
  account. Confirm that `db.users.countDocuments({ username: "<name>" })` is `0` for its exact
  spelling, then run `db.profiles.deleteOne({ username: "<name>" })`.

Run the script again until it reports `0`. The old server still accepts look-alikes, so run it once
more just before you deploy.

### 3. Check that staff addresses are verified

Staff now need a second factor, and an unverified account cannot set one up.

```js
db.users.find(
  { role: { $in: ["admin", "superadmin"] }, verified: { $ne: true } },
  { _id: 0, username: 1, email: 1 }
);
```

You should see no results. Ask each person listed to verify the address **before** you deploy, with
**Verify** in the app's account settings. Without it, their sign-in is refused with
`Verify your email address before signing in as staff.`

If someone is already locked out, confirm that the address is theirs, then run
`db.users.updateOne({ username: "<name>" }, { $set: { verified: true } })`.

At the next password sign-in each staff member is mailed a link to set up an authenticator app.

### 4. Check the services

Check the server's variables against [backend/.env.example](../../backend/.env.example):

- Every variable under "Required" is set, or the new server does not start.
- `FRONTEND_URL` is the exact origin the web app is served from, or every change is refused.

In the [operations runbook](runbook.md):

- [MongoDB must be a replica set, and `TRUST_PROXY_HOPS` must match your proxies](runbook.md#connect-the-external-services).
- [The Stripe webhook needs all four events, and the key decides which payments count](runbook.md#subscribe-the-stripe-webhook).

## Deploy

Follow [Deploy](deploy.md), and deploy the server and the web app together: neither works with the
previous version of the other. Choose a time when nobody is playing.

## After you deploy

### 5. Check the unique indexes

The server builds them each time it starts. In `mongosh`:

```js
db.users.getIndexes(); // must include username_ci and email_ci
db.profiles.getIndexes(); // must include username_ci
```

If one is missing, or the Cloud Run logs of `backend-run` show `Index build failed`, repeat step 2
and then restart the server by deploying it again.

### 6. Merge the old overall statistics

Run this once the new server is live. **It cannot be undone**: restoring the step 1 backup would
also drop everything played since the deploy. The first command changes no data and shows what the
second would do, so check its output before you run the second.

```bash
node scripts/merge-overall-stats.js --dry-run
node scripts/merge-overall-stats.js
```

You should see `would merge X of N profiles`, then `merged X of N profiles`. `N` must equal
`db.profiles.countDocuments()`. `0 of 0` means the wrong database: check step 1.

Running either command again is safe: a profile with nothing left to merge is not touched. If one
fails, fix what the message names and rerun it.

### 7. Watch the first payments

Follow [Deploy, check the deploy](deploy.md#check-the-deploy). In the Cloud Run logs, two messages
need action even though Stripe shows the delivery as successful:

| Log line contains               | Do this                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `does not match the Stripe key` | Fix the key ([runbook](runbook.md#subscribe-the-stripe-webhook)), then resend. |
| `refund it`                     | Refund that payment in the Stripe dashboard.                                   |

## Optional clean-up

### Old question credits

Questions submitted to earlier versions may carry a `createdBy` that the submitter typed, not their
own account name. The upgrade does not rewrite them, and no script does. The named account is shown
as the contributor, receives the moderation mail for the question, and has its credit removed if it
is deleted. To review the names:

```js
db.classicquestions.distinct("createdBy");
db.knowledgequestions.distinct("createdBy");
```

### Unused collection

The server no longer reads or writes `usedtokens`. Once the upgrade is verified, you can remove it
with `db.usedtokens.drop()`. This cannot be undone.
