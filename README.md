# The Rizz Quiz

A web quiz about memes, played alone or with friends.

- **Modes:** solo, co-op and versus, each as Classic (multiple choice) or Knowledge (type the answer),
  all against the clock.
- **Around the matches:** public and invite lobbies with chat, leaderboards, friends, coins and
  power-ups, and player-submitted questions that staff approve.

The web app is React and Vite (`frontend/`); the server is Express, Socket.IO and MongoDB
(`backend/`).

## Quick start

You need Node.js 22 and MongoDB (`mongod`) and [mongosh](https://www.mongodb.com/try/download/shell). On Windows, run the commands in Git Bash.
No mail or Stripe account is needed.
[Getting started](docs/development/getting-started.md) explains each step.

```bash
git clone https://github.com/tohyzhong/trivia-app.git
cd trivia-app
npm run setup
mkdir -p ~/mongo-dev
mongod --replSet rs0 --port 27018 --dbpath ~/mongo-dev   # keeps this terminal
```

In a second terminal, from the repository folder:

```bash
mongosh --port 27018 --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})'
sed 's/27017/27018/' backend/.env.example > backend/.env
echo "VITE_API_URL=http://localhost:8080" > frontend/.env
cd backend
npm run seed
node --import ../scripts/e2e/mail-outbox.mjs index.js    # keeps this terminal
```

`rs.initiate` prints `already initialized` when you run it again on the same data folder; that is fine.
The database is named by `CONNECTION_STRING` plus `NODE_ENV`, so `development`. `npm run seed` replaces
its question collections; if you share this MongoDB with other work, end `CONNECTION_STRING` with a
prefix of your own (see [getting started](docs/development/getting-started.md)).

In a third terminal, from the repository folder:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`, sign up, then open the verification link that the backend terminal
prints.

## Daily commands

Run these from the repository root.

| Command            | What it does                                                                  |
| ------------------ | ----------------------------------------------------------------------------- |
| `npm run dev`      | Starts both servers (needs a real mail account to send sign-up mail)          |
| `npm run test`     | Unit tests of both packages                                                   |
| `npm run lint`     | Lint, no warnings allowed                                                     |
| `npm run format`   | Formats the repository                                                        |
| `npm run e2e:core` | Core browser journeys ([setup](docs/development/testing.md#end-to-end-tests)) |

## Folders

| Folder      | Holds                                                                                |
| ----------- | ------------------------------------------------------------------------------------ |
| `frontend/` | Web app and its unit tests                                                           |
| `backend/`  | API, sockets, match rules (`game/`), question banks (`questiondata/`) and unit tests |
| `tests/`    | Playwright browser tests                                                             |
| `scripts/`  | End-to-end runner, spacing audit and ratchet check                                   |
| `docs/`     | Documentation                                                                        |

## Documentation

- [Documentation index](docs/README.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)

Made by [@Blerargh](https://github.com/Blerargh) and [@tohyzhong](https://github.com/tohyzhong).
