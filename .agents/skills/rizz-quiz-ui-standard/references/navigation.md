# Navigation: steps to each place

Use this table to check a new screen or a moved entry against the limit in [the UI standard](../SKILL.md) (Part 2, Navigation: at most 3 steps from the home page). Update a row in the same change that moves its path.

A step is one tap or click that opens something. Scrolling and closing do not count. Paths start on the home page, signed in.

The home page is the first screen after sign-in. Path entries are the words on the buttons ("Play" in the desktop top bar, "Play Now" on the home page's mode cards); the coin button is the coin balance with a plus sign, and the submit icon is the fixed icon at the bottom right of the play page. State: built = in the game now; being built = on a branch; sketch = accepted drawing, not coded; planned = no drawing yet.

Counted from the code on 2026-12-25, not yet on rendered screens. Count each row again on the page when its screen is accepted.

## Player destinations

| Destination        | Desktop path                            | Steps | Phone path                                  | Steps | State |
| ------------------ | --------------------------------------- | ----- | ------------------------------------------- | ----- | ----- |
| Solo game          | Play, Play Solo!, question type         | 3     | Play Now, Play Solo!, question type         | 3     | built |
| Public lobbies     | Play, Play Multiplayer!, Browse Lobbies | 3     | Play Now, Play Multiplayer!, Browse Lobbies | 3     | built |
| Join by room code  | Play, Join                              | 2     | Play Now, Join                              | 2     | built |
| Shop               | Play, Shop                              | 2     | Play Now, Shop                              | 2     | built |
| Buy coins          | Play, Shop, pack                        | 3     | Play Now, Shop, pack                        | 3     | built |
| Shop cosmetics tab | Play, Shop, Cosmetics                   | 3     | Play Now, Shop, Cosmetics                   | 3     | built |
| Shop from profile  | Profile, Shop                           | 2     | Menu, Profile, Shop                         | 3     | built |
| Leaderboard        | Play, View                              | 2     | Play Now, View                              | 2     | built |
| Submit a question  | Play, submit icon, question type        | 3     | Play Now, submit icon, question type        | 3     | built |
| Profile            | Profile                                 | 1     | Menu, Profile                               | 2     | built |
| Settings           | Settings                                | 1     | Menu, Settings                              | 2     | built |
| About              | About                                   | 1     | Menu, About                                 | 2     | built |
| Help               | Help                                    | 1     | Menu, Help                                  | 2     | built |
| Other profile      | Play, View, player name                 | 3     | Play Now, View, player name                 | 3     | built |
| Friends list       | Profile, Friends:                       | 2     | Menu, Profile, Friends:                     | 3     | built |
| Match history      | Profile, Match History                  | 2     | Menu, Profile, Match History                | 3     | built |
| Prestige dialog    | Profile, Prestige to P{n}               | 2     | Menu, Profile, Prestige to P{n}             | 3     | built |
| Daily Meme         | Play, Daily Meme                        | 2     | Play Now, Daily Meme                        | 2     | built |
| Daily archive      | Play, Daily Meme, Past puzzles          | 3     | Play Now, Daily Meme, Past puzzles          | 3     | built |

## Known gaps

| Gap                                                                                                          | What closes it                             |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| The Leaderboard button reads "View".                                                                         | Rename when the play page is next changed. |
| The header has a "Home" link but no logo that links home; sign-in pages hide the menu and offer only "Back". | Not scheduled.                             |

## Named exceptions

| Destination                                 | Steps     | Reason                                                                                                                       |
| ------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Admin dashboard and its tabs                | 3 or more | Staff tools are not counted. The path is Play, submit icon, Go to Admin Dashboard, and only a staff role sees the last step. |
| Manage User                                 | 4         | Staff tools are not counted. The path is Play, View, player name, Manage User, and only a staff role sees the last step.     |
| Starting a game from the profile on a phone | 4         | The limit counts from the home page; Play sits in the menu on other pages.                                                   |
