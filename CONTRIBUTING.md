# Contributing

Set up the project with [Getting started](docs/development/getting-started.md) first.

## Make a change

1. Branch from `main`.
2. Write the change with its tests ([Testing](docs/development/testing.md)).
3. Run the checks:

   ```bash
   npm run format:check
   npm run lint
   npm run test:scripts
   npm run knip
   ```

   Then, in `frontend` and in `backend`:

   ```bash
   npm run typecheck
   npm run test:coverage
   ```

4. Commit with a [Conventional Commits](https://www.conventionalcommits.org/) subject, for example
   `fix(game): keep player names out of the power-up log format string`. Say in the body what changes
   for users or callers, and why.
5. Open a pull request into `main`.

[Quality gates](docs/development/quality-gates.md) lists everything CI runs.

## Stacked pull requests

You may split a large change into pull requests that build on each other. A pull request into another
branch than `main` runs the quick checks only: the coverage thresholds, the ratchets and the
end-to-end tests run where the change lands on `main`.

## Rules CI enforces

- Coverage thresholds never go down.
- `tests/ui-baseline.json` and `tests/phone-known.json` only shrink.
- No lint warnings and no inline `eslint-disable` comments.

## Security and secrets

Report a vulnerability privately, as [SECURITY.md](SECURITY.md) describes, not in an issue or pull
request. Never commit a `.env` file or a real key.
