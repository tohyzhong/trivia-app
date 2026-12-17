---
name: rizz-quiz-game-design
description: How The Rizz Quiz designs and checks any game system that rewards, scores or charges players - coins and prices, streaks, power-ups, mode scoring, co-op and team payouts, progression, cosmetics and the shop. Research how other games handle the same need, prototype the maths, simulate it, check it against fun, fairness, sustainability and anti-collusion benchmarks, and bring a decision with evidence before any code. Use it whenever a task or idea touches rewards, scoring, progression, pricing or game balance, even if it only says "how many coins should this give", "is this fair" or "make it more rewarding". Not for UI layout (rizz-quiz-ui-standard) or for starting the local stack (rizz-quiz-local-validation).
---

# The Rizz Quiz: designing rewards, scoring and progression

A reward or scoring rule decides whether the game is fun, fair and sustainable, and a wrong number ships to every player at once. So each rule is researched, prototyped and simulated, and a maintainer decides on evidence before anything is built.

## Standing rules

- **No collusion advantage.** No mode, reward or scoring change may pay colluding players, or one person running several accounts, more than playing honestly. Show the worst case and test it.
- **Endless growth.** Progress never hits a wall where playing stops paying; it may slow, never stop.
- **A maintainer decides the numbers.** Propose bars and options with evidence; do not settle a reward value alone.

## Workflow

1. **Frame the question.** Write down the system, who it is for and what success looks like for each player type (casual, regular and heavy players, and spenders when money is involved; state the matches a day you assume for each). Read the current values in the code first: scoring and coin conversion in `backend/game/rules.js`, shop prices in `backend/routes/shop.js`. Name the decision to be made.
2. **Research other games** that solved the same need: official sites, patch notes and developer blogs first, reputable game press second, fan wikis only for numbers and labelled as such. Record what each does, the reward rhythm and any published reason or player backlash. Thin evidence is a valid result: say so instead of inventing a benchmark.
3. **Prototype the maths** as a small pure function with its parameters and test vectors. Derive by hand the typical case, the best case and the worst abuse case (colluders, several accounts, idling, quitting early). Days count in UTC; bought and earned currency stay apart.
4. **Simulate** each player type over weeks of play with a fixed random seed, under each candidate rule. State every assumption, such as answer accuracy and spending, and use real match data when it exists. Simulated players do not show real question difficulty.
5. **Check the benchmarks** below, each as a number with a proposed pass bar and its reason.
6. **Bring the decision** as an issue or pull request: the context in plain words, a chart (earnings per match and time to each milestone per player type, before and after), two or three options with what each changes, a recommendation and where every number came from.
7. **Build it** with the rule's test vectors, the abuse test and a test that replays the simulation.

## Benchmarks

| Benchmark      | What to measure                                                           | Proposed bar and why                                                                                          |
| -------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Excitement     | Matches between rewards for each player type; size of the biggest moments | The rhythm players of comparable games get, so the game neither showers nor starves them                      |
| Fulfilment     | Time to each milestone per player type                                    | Each milestone reachable by the player type it is meant for, or nobody chases it                              |
| Keep playing   | Value of coming back tomorrow against value of playing one more match     | A late match still pays something visible, so playing on is never pointless                                   |
| Fairness       | Heavy against regular progress; co-op and team pay against solo           | Time buys some lead, not an unreachable one; co-op never pays more than solo, or it becomes the farming route |
| No abuse       | Worst case for colluders and several accounts against honest play         | Never more than honest solo play                                                                              |
| Sustainability | Coins earned against coins spent per week per player type                 | Prices stay meaningful as balances grow                                                                       |
| Spending       | Time to earn an item against the price of the coins to buy it             | Every bought item can also be earned, and nothing bought affects scoring                                      |

Add any benchmark the design calls for, with how it is measured.
