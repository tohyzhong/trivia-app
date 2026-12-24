---
name: rizz-quiz-game-design
description: How The Rizz Quiz designs and proves any game system that rewards, scores or charges players - XP and levels, coins and prices, daily limits or diminishing returns, prestige, streaks, power-ups, mode scoring, co-op and team payouts, cosmetics and the shop. Research how other games handle the same need, prototype the maths, simulate it with the local match simulator and a progression simulation, check it against fun, fairness, sustainability and anti-collusion benchmarks, and bring the maintainer a decision with charts before any code. Use it whenever a task, plan row or idea touches rewards, scoring, progression, pricing or game balance, even if it only says "how many coins should this give", "add a level", "is this fair" or "make it more rewarding". Not for UI layout (rizz-quiz-ui-standard) or for starting the local stack (rizz-quiz-local-validation).
---

# The Rizz Quiz: designing rewards, scoring and progression

A reward or scoring rule decides whether the game is fun, fair and sustainable, and a wrong number ships to every player at once. So every such rule is researched, prototyped and simulated, and the maintainer decides on numbers and pictures before anything is built.

Claude Code loads this skill when a task matches the description; you can also invoke it explicitly as `/rizz-quiz-game-design`.

## Context: read before acting

- This skill and its simulation: `SKILL.md` and `scripts/progression_sim.py` in this folder.
- The project's decision record: the maintainer's numbered rulings on reward and progression decisions, cited below as R-numbers. Ask the maintainer where the current copy lives.
- The local match simulator: kept outside the repository, together with its recorded run data. Ask the maintainer for a copy before simulating.
- Research fact tables: keep them with the change that uses them (a branch, a pull request description or the project's decision record), so a reviewer can check every fact.

## Standing rules this skill enforces

- **No collusion advantage.** No mode, reward or scoring change may pay colluding players, or one person running several accounts, more than playing honestly. Show the worst case and test it in the simulator.
- **XP rewards activeness and experience; coins reward knowledge and correctness.** Keep the two apart. The one approved exception: level-ups pay coins (25 per level, 250 at every 10th level, 500 per prestige; decision record R165 and R167). Any other crossing (coins for time played, XP for coins) goes to the maintainer.
- **Endless growth.** Progress never hits a wall where playing stops paying; it may slow, never stop.
- **The maintainer decides the numbers and the rules.** You propose bars and options with evidence; you never settle a reward value yourself. The same holds for a rule that decides who gets a reward (what counts as a win, a cap, a bar): a change that can cost honest players goes to the maintainer as a proposal, even when a review asks for it as a fix.
- **Check a claimed abuse against its baseline in the code.** A finding that says one mode pays more or faster than another is accepted only after the other mode's own rule is read in the code and the two are compared like for like (same match length, same share of winners).

## Workflow

Keep a checklist of these steps with the change (its plan row or pull request description).

1. **Frame the question.** Write down the system, who it is for, and what success looks like for each player type. The assumed types are casual (about 3 matches a day), regular (about 10) and grinder (about 50), plus a spender if money is involved; say so when a design needs others. Find the current values in the code first (for example the power-up price, 40 coins, in `backend/routes/shop.js`; 1 coin per 100 points, as `POINTS_PER_COIN` in `backend/game/rules.js`). Name the decision the maintainer must make.
2. **Research other games.** Run a scoped research pass: today's date, one numbered row per game. Look at games that solved the same need: official sites, patch notes and developer blogs first, reputable game press second, fan wikis only for numbers and labelled as such. Record per game what it does, the reward rhythm, and any published reason or player backlash. Keep the findings with the change. Thin evidence is a valid result: say so instead of inventing a benchmark.
3. **Prototype the maths.** Write the rule as a small pure function with its parameters, and derive by hand the typical case, the best case, and the worst abuse case (colluders, several accounts, idling, quitting early). Keep it the shape the build will use: one function with test vectors that both the web game and the Roblox port can replay. Days count in UTC; bought and earned currency stay apart.
4. **Simulate.**
   - Per-match outcomes come from the local match simulator, kept outside the repository (ask the maintainer for a copy and its usage: `--self-check` first, then `--mode all --matches <n> --concurrency <n> --resume`). It plays bot matches against a local server on port 8090 and writes one record file per run. Start the local database first as `/rizz-quiz-local-validation` describes, keep one stack at a time, and use concurrency 1 to 2 unless you measured that the machine takes more. Bots do not show real question difficulty, and their coin income is bot income too: say so on every proposal that uses it, and prefer real match data when it exists.
   - Long-run progression comes from `scripts/progression_sim.py` (this skill): it replays every recorded player result (XP from correct answers and wins, coins as the game paid them) for each player profile over up to 400 days under each candidate daily-XP rule, and prints days to levels 10, 25 and 50, what a floor match is worth, the grinder-to-regular ratio, and the first day each price becomes affordable. Change the CONSTANTS block for a new design (rules, profiles, rewards, prices) and the three formula functions (`match_xp`, `level_cost`, `mult`) for a new formula; keep the seed. Coin spending is modelled for power-ups only (`POWERUPS_PER_MATCH`, an assumption to set per scenario; it prints coins earned, spent and kept per week); add other sinks the same way. The simulator's records are local run data outside the repository: pass their folder as the first argument. Prestige and levels past 50 are not modelled in this script; a variant that models them, with the candidate comparison behind the chosen numbers, is kept with the project's decision records (ask the maintainer).
   - Check the machine's load first and leave about 20 % of its threads free; keep heavy runs at low priority.
5. **Check the benchmarks** below, each as a number with its pass bar. Where a bar is not settled, propose one with its reason and put it to the maintainer.
6. **Bring the decision to the maintainer**: a written proposal that holds the context in plain words, a chart (days to milestones per player type, earnings per match, before and after), two or three options with what each changes, a recommendation, and where every number came from. The proposal goes into the change's pull request description or the project's decision process; the answer is recorded in the project's decision record with the date and the maintainer's words.
7. **Hand it to the build.** The plan row for the change carries the rule, its test vectors, the abuse test, and a test that replays the simulation. Tell whoever maintains the Roblox port about the change as information, not as a go-ahead.

## Benchmarks

| Benchmark      | What to measure                                                                                                                                          | Settled bar (maintainer-approved) or how to propose one                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Excitement     | How often something good happens: matches between rewards or level-ups for each player type; size of the biggest moments (a level-up, a prestige, a win) | Propose from the research: the cadence players of comparable games get                                                                                                         |
| Fulfilment     | Milestones reachable in a realistic time: days to levels 10, 25 and 50 and to each prestige, per player type                                             | Level 50 for a grinder takes over 5 weeks (decision card 7b; accepted with the 20% floor, R168)                                                                                |
| Keep playing   | Value of coming back (first-match-of-the-day bonus) against value of grinding; what a match past the daily slowdown is still worth                       | A match at the daily floor is worth at least 1% of a level around level 30 (proposed on decision card 7b from the maintainer's 'not pointless' test, R167; accepted with R168) |
| Fairness       | Ratio of grinder to regular progress; co-op and team pay against solo                                                                                    | Grinder at most about 2x a regular player (decision card 7b, R168); co-op never pays more than solo (R165)                                                                     |
| No abuse       | Worst case for colluders and several accounts against honest play in parallel                                                                            | Never more than honest solo play                                                                                                                                               |
| Sustainability | Coins earned against coin sinks per week per player type; whether prices stay meaningful as players accumulate                                           | Not settled: propose days to afford each price tier per player type (the script prints them)                                                                                   |
| Spending       | Time a player needs to earn a cosmetic against the price of the coins to buy it; nothing pay-to-win                                                      | Cosmetics never affect scoring; every bought item is also earnable unless the maintainer rules otherwise                                                                       |

Add any benchmark the design calls for (for example streak length or comeback chances), with how it is measured.

## Files

- `scripts/progression_sim.py`: the progression simulation used for the 17 December 2026 daily-XP decision. Its constants hold the approved values: match XP 20 + 5 per correct (no XP for winning, R185: a win paid two accounts of one person more than honest play), +50 XP for the first match of the day, level n to n + 1 costs 100 + 25 x (n - 1) XP, full XP for 5 matches then 15% less per match with a 20% floor, 25 coins per level and 250 at every 10th, cosmetic price tiers 200, 600, 1,500 and 4,500 coins (R178), power-up 40 coins (`backend/routes/shop.js`). The level cost keeps the same formula past level 50 (no flat cost; R208 replaced the earlier 1,325). Prestige k needs level 50 + 15 x (k - 1) (50, 65 ... 185 for the tenth) and gives an XP bonus of 1 + 0.5 x k on the whole match XP including the +50, never on coins; after the tenth prestige the level resets once more and then climbs for ever at 6 times XP with a title every 100 levels (R207, R208; chosen by simulation on 19 December 2026: a regular player reaches the tenth prestige in about 3.3 years). Rewards are per account: several accounts of one person are an accepted, stated limit (R207). Earned coins are spent before bought coins (R185).
- The match simulator, and the research behind the levels and prestige design, are kept with the project's records outside the repository (ask the maintainer).

## Boundaries

- Never settle a reward value yourself: every number, and every rule that decides who gets a reward, goes to the maintainer as a proposal with evidence, even when a review asks for it as a fix.
- No mode, reward or scoring change may pay colluding players, or several accounts of one person, more than honest play; show the worst case and test it in the simulator.
- XP rewards activeness and experience, coins reward knowledge and correctness; the level-up coin payout is the one approved crossing, every other crossing goes to the maintainer.
- Accept a claimed imbalance only after the other mode's own rule is read in the code and the two are compared like for like.
- Thin research evidence is a valid result: report it as thin instead of inventing a benchmark.

## Done when

- The question is framed with the current values found in the code, and the decision the maintainer must make is named.
- Research findings are recorded per game with the change, thin evidence labelled as such.
- The prototype is a pure function with parameters and test vectors that both the web game and the Roblox port can replay.
- The local match simulator and the progression simulation have run, and every benchmark carries its settled bar or a proposed bar with its reason.
- The proposal is written with the context in plain words, a chart, two or three options with what each changes, a recommendation and the source of every number; the answer is recorded in the project's decision record with the date and the maintainer's words.
- The plan row carries the rule, its test vectors, the abuse test and the simulation-replay test, and the Roblox port's maintainers have been told about the change as information, not as a go-ahead.
