# Release checks: which check for which gate

The checks a change passes before its pull requests are published, in order. The repository runs the checks below directly; the container lanes, scan scripts and stack tooling of earlier phases are kept with the project's records outside the repository (ask the maintainer).

| Check                                                             | How                                                                                                                                                                         |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every branch: format, types, lint, both unit suites, script tests | `npm run format:check`, `npm run lint`, `npm run test`, `npm run test:scripts`, `npm run typecheck --prefix frontend`, `npm run typecheck --prefix backend`, `npm run knip` |
| Browser tests three times on the last branch of a stack           | `bash scripts/e2e-local.sh --full`, three clean runs (the bar earlier phases set)                                                                                           |
| Container run like GitHub's, with coverage floors                 | outside the repository (ask the maintainer); never two lanes over one branch, one log per run                                                                               |
| Test strength, and its confirmation on the final content          | mutation tooling outside the repository (ask the maintainer)                                                                                                                |
| Security scans                                                    | outside the repository (ask the maintainer); GitHub's CodeQL runs only after publishing                                                                                     |
| Nothing internal in commits or texts                              | check every commit message and text for private paths, machine names and credentials before publishing                                                                      |
| Push, draft pull requests, checks                                 | after the maintainer's go-ahead                                                                                                                                             |

Checks with a time limit (unit suites, container and browser runs) run alone on a calm machine. Backend unit tests on the host need `MONGOMS_SYSTEM_BINARY` pointed at a local mongod binary, or they download one first (SKILL.md, Gotchas).

## Container runs: three traps

Where container lanes are used (outside the repository), each of these has cost a run before:

- **The image must carry CI's Node major.** The image is chosen from the branch's Playwright version. A run on another Node major is void, whatever it prints: record it as invalid and run again.
- **A lane stopped by hand leaves its lock.** Remove the lane's lock file, confirm the removal, stop the lane's containers and remove its networks. Otherwise the next run waits on the lock without saying so.
- **A focus pattern sits inside a lookahead:** group alternatives as `(?:A|B|C)`. An ungrouped pattern can match nothing and still exit 0, so read how many tests ran.
