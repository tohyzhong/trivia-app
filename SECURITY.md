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

Every pull request runs `npm audit --omit=dev` (failing on a high or critical advisory) and `osv-scanner` on the root, `backend` and `frontend` lockfiles, `gitleaks` on the history, and CodeQL on the JavaScript and TypeScript sources (`.github/workflows/security.yml`). Dependabot opens weekly update pull requests for the three lockfiles and the GitHub Actions. What the scans leave out is listed with its reason in `security.yml` and `.github/codeql/codeql-config.yml`.

## Security model

Sessions, the staff second factor and mailed links are described in
[docs/reference/security-model.md](docs/reference/security-model.md).
