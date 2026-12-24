# Agent instructions

The Rizz Quiz: a React web app (`frontend/`) and an Express, Socket.IO and MongoDB server
(`backend/`). Read [README.md](README.md) and the [documentation index](docs/README.md).

## Before calling work done

From the repository root:

- `npm run format:check`
- `npm run lint`
- `npm run test:scripts`
- `npm run knip`

In both `frontend` and `backend`:

- `npm run typecheck`
- `npm run test:coverage`

For a change to behaviour a player sees, also `npm run e2e:core`
([setup](docs/development/testing.md#end-to-end-tests)).

## Boundaries

- Never edit `tests/ui-baseline.json`, `tests/phone-known.json` or a coverage threshold to make a run
  pass.
- No inline `eslint-disable`; the limits are in the `eslint.config.mjs` files.
- Never open, print or commit a `.env` file or a key.
- Never point a script at a database that is not local.
- The server runs as one instance: sockets and limits live in its memory
  ([deploy](docs/operations/deploy.md#run-one-server-instance)).

## Where facts live

- Environment variables: `backend/.env.example`.
- Sessions, staff codes, mailed links: `docs/reference/security-model.md`.
- Scoring and coin rules: `backend/game/rules.js`.

## Skills

Load the matching one - `.claude/skills/` for Claude Code, `.agents/skills/` for other agents (Codex, Cursor, Copilot, Gemini and the rest) - or open its `SKILL.md` and follow it:

| Work                                                | Skill                        |
| --------------------------------------------------- | ---------------------------- |
| Any screen, component or effect                     | `rizz-quiz-ui-standard`      |
| Running, browser-testing or screenshotting the game | `rizz-quiz-local-validation` |
| Writing or reviewing questions                      | `rizz-quiz-question-design`  |
| Scoring, rewards, prices or progression             | `rizz-quiz-game-design`      |
