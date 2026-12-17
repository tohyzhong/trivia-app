---
name: rizz-quiz-question-design
description: How The Rizz Quiz writes, reviews and fixes trivia questions so every one is backed by research, has exactly one clear answer, gives nothing away, and the bank stays varied and tasteful - the research, draft, review and fix pipeline, the writing rules and the giveaway scan. Use it whenever questions are drafted, imported, reviewed, topped up or fixed, when a new category or topic is proposed, and when facts are researched for questions, even if the request only says "add more questions", "check these questions" or "is this question fair". Not for scoring or rewards (rizz-quiz-game-design) or UI (rizz-quiz-ui-standard).
---

# The Rizz Quiz: designing questions

Players argue with a question the moment two answers look right, and a wrong or unfair question costs more trust than ten good ones earn. So every question rests on a checked fact, has one reading and one answer, and the bank is varied enough that a match never feels like one topic five times.

## Where questions live

The banks are the JSON files in `backend/questiondata/`; `npm run seed` in `backend/` loads them into a development database. A multiple-choice (Classic) record has `question`, `options` (four), `correctOption` (1 to 4), `explanation`, `category` and `difficulty` (1 to 3). Open-answer (Knowledge) records have an image address as the question and the answer text as `correctOption`. Files ending in `Tests.json` are test data.

## The pipeline

1. **Research facts, never invent them.** Confirm each fact on a page you opened, and note its URL, the page date, a second source where possible, and how well known it is (1 widely known, 2 fans, 3 deep cut). Only confirmed facts become questions.
2. **Draft** questions from the facts, following the rules below.
3. **Review independently.** Someone who did not write the questions checks accuracy against the source, wrong options that are secretly right, giveaways, taste, wording, difficulty and links, and opens a sample of the sources.
4. **Fix** every accuracy, secretly-right, taste and wording finding; reword giveaways first and drop only what cannot be saved; refill from unused confirmed facts, on new subjects.
5. **Scan** all banks with `python3 .claude/skills/rizz-quiz-question-design/scripts/scan_cross_bank.py` (Python 3.6 or newer). It lists answers that appear in another question; judge every hit your questions are part of. A common word used as context can be a false positive.
6. **Sign-off.** A reviewer approves the pull request, which lists the facts with their sources and every judgement call.

## Writing rules

- **One clear reading, one answer.** A well-informed player must not be able to defend another option or ask "which one do you mean?". When several posts, videos, ceremonies or versions exist, name the exact one (platform, date, episode). Say who measured any "first", "biggest", "most" or record ("per Wikipedia", "per Billboard"). A figure that changes gets its date. Game data that changes often (rarity tiers, prices) names its source and date.
- **Backed by research.** The correct answer follows from the cited source alone; dates and numbers exactly as it has them.
- **Variety.** At most 3 questions per subject (a character, person, event, word or game) in a bank, and never two that test the same fact from two angles. Prefer answers that are a name, place or short phrase; keep date and number answers to about a third.
- **No giveaways.** No question's text or explanation names the correct answer of another question, in any bank. Generic context words are exempt, as listed in the scan.
- **Options.** Four, one clearly right; wrong options plausible and from the same world, never jokes, never secretly true, similar in length and form. Correct positions spread evenly.
- **Taste.** Nothing sexual, including slang with a sexual origin and risque song titles; no accusations about real people; nothing violent or political; nothing mocking a group, nationality or ethnicity. Never name a private person or a creator's handle: pin a post by platform and date instead. A controversial public figure or an animal-harm story needs a maintainer's agreement before it is used.
- **Difficulty** judged honestly per question; never retag to hit a target mix.
- **Form.** Question under 140 characters, plain English, no emoji in the question; the explanation teaches the fact in a sentence or two and ends with the source as a Markdown link.
