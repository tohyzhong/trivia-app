# Getting started

Set up the game on your machine, without a mail or Stripe account.

## Before you begin

- Node.js 22.
- MongoDB with `mongod` and [mongosh](https://www.mongodb.com/try/download/shell) on your path. The server writes staff actions and account
  deletions in transactions, which only a replica set allows.
- Git, and on Windows Git Bash for the commands below.

## 1. Install

```bash
git clone https://github.com/tohyzhong/trivia-app.git
cd trivia-app
npm run setup
```

## 2. Start MongoDB as a replica set

Create a data folder and start the server. It keeps this terminal:

```bash
mkdir -p ~/mongo-dev
mongod --replSet rs0 --port 27018 --dbpath ~/mongo-dev
```

In a second terminal, initiate the set, once per data folder:

```bash
mongosh --port 27018 --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})'
```

You should see `ok: 1` on a new data folder. If the set is already initiated, `already initialized` is the expected reply and is fine.

## 3. Create the two `.env` files

```bash
sed 's/27017/27018/' backend/.env.example > backend/.env
echo "VITE_API_URL=http://localhost:8080" > frontend/.env
```

The `sed` line changes the port in `CONNECTION_STRING` to `27018`. The server opens the database named
by `CONNECTION_STRING` plus `NODE_ENV`, which is `development` here. To keep this game apart from other
work in the same MongoDB, end `CONNECTION_STRING` with a prefix of your own, for example
`mongodb://127.0.0.1:27018/mygame-` (the database becomes `mygame-development`). Leave `NODE_ENV` as it
is: it also decides how the server runs. The other placeholder values are
enough to start: payments fail until you set real Stripe test keys, and mail is printed instead of
sent (next step). [backend/.env.example](../../backend/.env.example) explains every variable.

## 4. Load the questions and start both servers

```bash
cd backend
npm run seed
node --import ../scripts/e2e/mail-outbox.mjs index.js
```

`npm run seed` replaces both question banks of the database from step 3, players' submissions
included. It prints `Questions added.` when the questions are loaded. The `--import` preload prints
each mail and its link in the terminal instead of sending it. The server then prints
`Server is running on port 8080`.

In another terminal, from the repository root:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`.

With a real mail account in `EMAIL_USER` and `EMAIL_PASS`, run `npm run dev` from the repository root
instead. It starts both servers and restarts the backend when a file changes.

## 5. Make your first account

1. Sign up in the app.
2. Open the `[mail-outbox] link:` address from the backend terminal and confirm it.
3. Sign in and start a solo game.

To use the admin and moderation pages,
[make your account a superadmin](../operations/runbook.md#create-the-first-superadmin). The
authenticator enrolment link is printed in the backend terminal too.

## Next

- [Testing](testing.md)
- [Quality gates](quality-gates.md)
