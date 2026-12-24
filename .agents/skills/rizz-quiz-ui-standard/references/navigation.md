# Navigation: steps to each place

Use this table to check a new screen or a moved entry against the limit in [the UI standard](../SKILL.md) (Part 2, Navigation: at most 3 steps from the home page). Update a row in the same change that moves its path.

A step is one tap or click that opens something. Scrolling and closing do not count. Paths start on the home page, signed in.

The home page is the first screen after sign-in. Path entries are the words on the buttons ("Play" in the desktop top bar, "Play Now" on the home page's mode cards); the coin button is the coin balance with a plus sign, and the submit icon is the fixed icon at the bottom right of the play page. State: built = in the game now; being built = on a branch; sketch = accepted drawing, not coded; planned = no drawing yet.

Counted from the code and the accepted sketches on 2026-12-19, not yet on rendered screens. Count each row again on the page when its screen is accepted. Update a row in the same change that adds, moves or renames its entry, and record the rendered step count at both sizes. Remove stale planned or sketch rows when they are resolved, and empty the known-gaps list as gaps close.

## Player destinations

| Destination        | Desktop path                            | Steps | Phone path                                  | Steps | State                                       |
| ------------------ | --------------------------------------- | ----- | ------------------------------------------- | ----- | ------------------------------------------- |
| Solo game          | Play, Play Solo!, question type         | 3     | Play Now, Play Solo!, question type         | 3     | built                                       |
| Public lobbies     | Play, Play Multiplayer!, Browse Lobbies | 3     | Play Now, Play Multiplayer!, Browse Lobbies | 3     | built                                       |
| Join by room code  | Play, then type the code                | 1     | Play Now, then type the code                | 1     | being built                                 |
| Shop               | Play, coin button                       | 2     | Play Now, coin button                       | 2     | built                                       |
| Buy coins          | Play, coin button, pack                 | 3     | Play Now, coin button, pack                 | 3     | built                                       |
| Shop cosmetics tab | Play, coin button, Cosmetics            | 3     | Play Now, coin button, Cosmetics            | 3     | sketch                                      |
| Leaderboard        | Play, View                              | 2     | Play Now, View                              | 2     | built                                       |
| Submit a question  | Play, submit icon, question type        | 3     | Play Now, submit icon, question type        | 3     | built                                       |
| Profile            | Profile                                 | 1     | Menu, Profile                               | 2     | built                                       |
| Settings           | Settings                                | 1     | Menu, Settings                              | 2     | built                                       |
| Prestige dialog    | Profile, Prestige                       | 2     | Menu, Profile, Prestige                     | 3     | sketch                                      |
| Daily Meme         | Play, Daily Meme                        | 2     | Play Now, Daily Meme                        | 2     | planned: the entry is added with the screen |

## Known gaps

| Gap                                                                                                                                                                    | What closes it                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| The Shop opens only from the game pages: from the profile on a phone, buying coins or the cosmetics tab is 4 taps (Menu, Play, coin button, then the tab or the pack). | A Shop button on the profile's collection, added with the cosmetics screens. |
| The coin button shows a number and a plus sign, with no word.                                                                                                          | The word "Shop" on the button, added with the Shop's cosmetics tab.          |
| The Leaderboard button reads "View".                                                                                                                                   | Rename when the play page is next changed.                                   |
| The header has a "Home" link but no logo that links home; sign-in pages hide the menu and offer only "Back".                                                           | Not scheduled.                                                               |

## Named exceptions

| Destination                                 | Steps     | Reason                                                                                                                                                                                  |
| ------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin dashboard and its tabs                | 3 or more | Staff tools are not counted.                                                                                                                                                            |
| Starting a game from the profile on a phone | 4         | The limit counts from the home page; Play sits in the menu on other pages. Buying from the profile is the same path and is listed under Known gaps, because a planned change closes it. |
