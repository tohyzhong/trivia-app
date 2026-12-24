---
name: rizz-quiz-question-design
description: How The Rizz Quiz writes, reviews and fixes trivia questions so every one is backed by research, has exactly one clear answer, gives nothing away, and the bank stays varied and tasteful - the research-verify-draft-review-fix pipeline, the writing rules the maintainer set, and the cross-bank giveaway scan. Use it whenever questions are drafted, imported, reviewed, topped up or fixed for any category or question bank, when a new category or topic is proposed, and when facts are researched for questions, even if the request only says "add more questions", "make this category better", "check these questions" or "is this question fair". Not for game scoring or rewards (rizz-quiz-game-design) or UI (rizz-quiz-ui-standard).
---

# The Rizz Quiz: designing questions

Players argue with a question the moment two answers look right, and a wrong or unfair question costs more trust than ten good ones earn. So every question rests on a checked fact, has one reading and one answer, and the bank is varied enough that a match never feels like the same topic five times.

Claude Code loads this skill when a task matches the description; you can also invoke it explicitly as `/rizz-quiz-question-design`.

## Context: read before acting

- This skill and its scan: `SKILL.md` and `scripts/scan_cross_bank.py` in this folder.
- The verified fact tables, their reviews and the question banks: content records maintained outside the repository, together with the project's findings register. Ask the maintainer where the current copies live before adding to them.

## The pipeline

1. **Research facts, never invent them.** For a category or topic, a scoped research pass (today's date, a numbered row table) collects facts, each confirmed on a page actually opened, with its URL, page date, a second source where possible, and how well known it is (1 widely known, 2 fans, 3 deep cut). Rows are CONFIRMED, UNCONFIRMED or CONFLICT; only CONFIRMED rows become questions. Keep the tables with the fact records, and add a short "rulings" note at the end of a table for rows that must not be used or only in a certain way.
2. **Draft** questions from the rows, following the rules below; every question records its row in `fact`.
3. **Review independently**: a reviewer who did not write the questions checks accuracy against the row, wrong options that are secretly right, giveaways, taste, wording, difficulty and links, and opens a sample of sources.
4. **Fix** every accuracy, secretly-right, taste and wording finding; reword giveaways first and drop only what cannot be saved; refill from unused confirmed rows. When the rows run out, research more facts on NEW subjects rather than repeat a subject.
5. **Check** each bank with the per-bank check script (kept with the bank records outside the repository; ask the maintainer for it), then run `scripts/scan_cross_bank.py` (this skill) across all banks: a match can mix categories, so no bank may give away another's answer. Both must be clean.
6. **Maintainer review**: a reading page with correct answers marked and sources linked, one summary per bank, and every judgement call flagged.

## Writing rules (the maintainer's)

- **One clear reading, one answer.** A well-informed player must not be able to defend another option or ask "which one do you mean?". When several posts, videos, ceremonies or versions exist, name the exact one (platform, date, episode). Name who measured any "first", "biggest", "most" or record ("per Wikipedia", "per Billboard"). A figure that changes gets its date ("as of January 2026"). Game data that changes often (rarity tiers, prices) names its source and date.
- **Backed by research.** The correct answer follows from the cited row alone; dates and numbers exactly as the row has them. No row, no question.
- **Variety.** At most 3 questions per subject (a character, person, event, word or game) in a bank, and never two that test the same fact from two angles. Spread new questions over many subjects. Prefer answers that are a name, place or short phrase; keep date and number answers to about a third.
- **No giveaways.** No question's text or explanation names the correct answer of another question, in any bank. Generic words (a month, a big platform as context, the category's own name) are exempt, as listed in the scan.
- **Options.** Four, one clearly right; wrong options plausible and from the same world, never jokes, never secretly true (check them against the sources), similar in length and form. Correct positions spread evenly (about 25 % each).
- **Taste.** Nothing sexual, including slang with a sexual origin and risque song titles; no accusations about real people; nothing violent or political; nothing mocking a group, nationality or ethnicity. Never name a private person or a creator's handle (in questions, options or explanations): pin a post by platform and date instead. A controversial public figure or an animal-harm story goes to the maintainer before it is used.
- **Difficulty** judged honestly per question (1 widely known, 2 fans, 3 deep cut); never retag to hit a target mix, report the real split.
- **Form.** Question under 140 characters, plain English, no emoji in the question; the explanation teaches the fact in a sentence or two and ends with the source as a Markdown link to the row's URL.

## Files

- `scripts/scan_cross_bank.py`: the cross-bank giveaway scan (any bank size; pass the questions folder as an argument). Bank records: `question`, `options`, `correctOption` 1-4, `explanation`, `category`, `difficulty`, `fact`. The banks themselves are content records kept outside the repository (ask the maintainer).

## Boundaries

- Only CONFIRMED rows become questions; a question without a cited row is not written.
- One clear reading, one answer; no question's text or explanation names the correct answer of another question, in any bank.
- At most three questions per subject, and never two that test the same fact from two angles.
- Wrong options are plausible and from the same world, never jokes, never secretly true; the taste rules and the no-private-names rule are absolute.
- Difficulty is judged honestly per question and never retagged to hit a target mix.
- The per-bank check script (outside the repository; ask the maintainer) and `scripts/scan_cross_bank.py` must both be clean before anything goes to the maintainer.

## Done when

- The research table is kept with the fact records, with URL, page date and difficulty rating per row, and a "rulings" note where rows must not be used or only in a certain way.
- Every drafted question records its row in `fact` and follows the writing rules.
- An independent reviewer who did not write the questions has checked accuracy, secretly-right options, giveaways, taste, wording, difficulty and links, and every finding is fixed or the question dropped.
- Both the per-bank check and the cross-bank scan are clean.
- The reading page for the maintainer marks the correct answers, links the sources, flags every judgement call, one summary per bank.
