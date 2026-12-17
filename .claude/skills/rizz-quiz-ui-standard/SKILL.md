---
name: rizz-quiz-ui-standard
description: The UI and UX standard of The Rizz Quiz - room to breathe, one spacing scale, exact alignment, readable text, calm screens with visual noise only for celebrations, wins and themed moments - with its measurable numbers and how a screen is accepted. Use it before designing, building, restyling or reviewing any screen, component, dialog, effect or animation of the web app, even if the request only says "add a button", "new page", "make it look nicer" or "check the layout". Not for backend-only work, and not for starting the local stack (rizz-quiz-local-validation).
---

# The Rizz Quiz: UI and UX standard

One standard for every screen, so the game looks like one product however many people build it. Part 1 is the principle, Part 2 the web game's numbers, Part 3 how a screen is accepted. Published standards are cited by name, with links in [references/sources.md](references/sources.md).

The standard applies to everything a change adds or touches. Older screens still carry findings, recorded in `tests/ui-baseline.json`; they may only shrink.

## Part 1: The principle

1. **Design at the reference size first.** A full-screen wide desktop view is the reference; smaller screens are checked as well and never become the reference.
2. **Room to breathe.** Every component has clear space around it and nothing touches unless it belongs together. Related things sit closer than unrelated ones.
3. **One spacing scale.** Every padding, margin and gap is a step of one scale; a value off the scale is a defect, because mixed values make a screen look assembled from parts.
4. **Stated minimum distances** inside a card, between texts in a row, between controls, between cards, between sections and from the screen's edge.
5. **Alignment has zero tolerance.** Items of one column share one edge or one centre line; numbers in a list or table are right-aligned in one column; an icon is centred on its text; elements with the same role have the same height, and the same width where they stand in one group (the answer buttons, the rows of one list, the cards of one grid). A small offset is the worst kind, because it reads as an accident.
6. **Text can be read.** Running text has a minimum size that never shrinks on small screens; contrast is at least 4.5 to 1 for text and 3 to 1 for large text, control boundaries and icons that carry meaning (WCAG 1.4.3, 1.4.11). No text is cut off or overlapped.
7. **Controls can be hit.** A control has a minimum size, larger for touch (44 by 44 from Apple and WCAG 2.5.5; WCAG 2.5.8's floor for any pointer is 24 by 24).
8. **Colour is never the only cue** (WCAG 1.4.1): a right or wrong answer, a selected option, an error, a disabled or finished state also show a word, an icon or a shape.
9. **Safe areas and the platform's own controls.** Nothing essential sits under system bars, cut-outs or the platform's on-screen controls.
10. **Calm by default; noise only where it means something.** Visual noise belongs to celebrations, wins and themed (brainrot, the game's meme-slang theme) moments, and nowhere else.
    - Noise is welcome at: a correct answer at the reveal, a streak being reached, a win and the podium, a purchase or reward, a themed moment.
    - Outside those moments, motion must carry meaning (a state changing, feedback to an action); motion that only decorates is left out.
    - While a question is open (from its appearance until the reveal) nothing animates in or beside the question and its answers except the countdown and the response to the player's own action, because an effect there competes with the one thing the player must read.
    - An effect plays once per event, ends by itself and leaves the screen as it was. It is never drawn above the result text, the scores or a control, and never takes pointer input.
    - Nothing flashes more than three times in any second (WCAG 2.3.1). No screen shake. With reduced motion set, celebration effects are not shown and other movement becomes a short fade or nothing.
11. **Consistency.** The same thing looks and sits the same on every screen: one button style per role, one card style, one place for the primary action.
12. **Measure, then look.** A screen is measured after it has settled (no entrance animation running) at each checked size, and then looked at. What a change adds starts and ends at zero findings.

## Part 2: The web game's numbers

Reference size 1920 by 1080 CSS px, full screen. Phone check: 390 by 844 portrait. Every minimum applies at both sizes: a phone layout stacks and reflows, it does not shrink padding or gaps.

Terms, as the audit measures them (`scripts/ui-audit.mjs`): a **card** is a box with a visible border, background or shadow, with padding and visible content. A **control** is a button, input, select, textarea or `[role=button]`. A **row** is a set of siblings whose vertical ranges overlap by at least half the smaller height. A **section** is a block that holds cards or lists under one heading. **Running text** is every sentence and label; only a badge or counter may be smaller.

| Rule                              | Value on the web                                                                                                                                                                                                                                                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spacing scale                     | 4, 8, 12, 16, 24, 32, 48, 64 px; 0 and `auto` are allowed; no other literal, no per-element margin arithmetic                                                                                                                                                                                                                           |
| Inside one item                   | an icon to its text 8; stacked lines of one item (a title over its value) 4 or 8                                                                                                                                                                                                                                                        |
| Card padding                      | at least 24 px on the smallest side                                                                                                                                                                                                                                                                                                     |
| Text to text in a row             | at least 16 px between two separate texts, as the row's `gap`, never spaces or per-item margins                                                                                                                                                                                                                                         |
| Control to control                | at least 16 px                                                                                                                                                                                                                                                                                                                          |
| Card to card / section to section | at least 24 px / at least 48 px                                                                                                                                                                                                                                                                                                         |
| Screen edge                       | content at least 24 px from the viewport edge                                                                                                                                                                                                                                                                                           |
| Content column                    | at most 1200 px wide, centred, on every page outside the game screens                                                                                                                                                                                                                                                                   |
| Game screens                      | new in-game content goes into the existing areas                                                                                                                                                                                                                                                                                        |
| Text                              | running text at least 16 px; badges and counters at least 12 px; paragraphs with line height about 1.5 and at most 80 characters per line (WCAG 1.4.8, 1.4.12)                                                                                                                                                                          |
| Contrast                          | 4.5 to 1 for text; 3 to 1 for large text (24 px, or about 19 px bold), control boundaries, focus rings and meaningful icons                                                                                                                                                                                                             |
| Control size                      | buttons and inputs at least 40 px high on desktop and at least 44 by 44 px on the phone; no pointer target under 24 by 24 px anywhere                                                                                                                                                                                                   |
| Keyboard                          | every control has a visible focus ring; tab order follows reading order                                                                                                                                                                                                                                                                 |
| States                            | disabled, loading, done and error look different by more than colour                                                                                                                                                                                                                                                                    |
| Alignment                         | edges and sizes are equal after rounding to whole CSS px; an icon's box centre equals the centre of its text's line box                                                                                                                                                                                                                 |
| Numbers in lists                  | right-aligned to one edge, `font-variant-numeric: tabular-nums`                                                                                                                                                                                                                                                                         |
| Phone layout                      | no sideways scroll, no overlap, no clipped control, nothing covering another screen's controls                                                                                                                                                                                                                                          |
| Motion                            | feedback transitions at most 400 ms; a celebration lasts at most 5 seconds (WCAG 2.2.2), is `pointer-events: none` and `aria-hidden`, plays once per event (not again on re-render or reconnect) and is removed when done; under `prefers-reduced-motion: reduce` celebrations are not rendered and other movement is a fade or nothing |

No type scale or icon sizes are fixed. Use a text or icon size only if the same computed size already occurs on a screen or in an existing component.

How to meet them while building:

- If a design seems to need 20 px, it needs 16 or 24: choose by what the gap separates (inside an item, between items, between cards).
- One row component per list, one card component per kind of card. Near-miss edges come from sibling rows built separately with different borders, icon boxes or padding.
- Lay rows out with flex or grid and `gap`; give numbers their own fixed column.
- Reuse the existing components and styles before adding one; a second button style is a consistency defect.
- Let an entrance animation finish before anything is measured or asserted.

## Part 3: How a screen is accepted

Run these for every screen a change adds or touches, at 1920 by 1080 and at 390 by 844. Local stack, accounts and screenshots: `rizz-quiz-local-validation`.

1. **Measuring audit.** `scripts/ui-audit.mjs`, run by the browser tests through `auditScreen` in `tests/fixtures.js`, measures five rules on the settled page: two texts in a row closer than 16; a row's left edge off the most common edge of its list; that offset being 1 to 3 px; a spacing value off the scale; card padding under 24. Hidden elements are not measured. The stored counts were measured with Windows fonts, so the spacing rules are skipped on macOS and Linux. There, do the measured review of step 3 for spacing; a maintainer on Windows runs the audit before merge. Centred text and a centred picture are not compared by left edge; judge their centre line in step 3, where any offset counts.
   - Every element a change adds has zero findings: read the finding list by selector, because a stored count alone can hide a new finding behind one fixed elsewhere.
   - A new or rebuilt screen has zero findings and no entry in `tests/ui-baseline.json`.
   - Never add to the baseline or raise a count to make a run pass.
2. **Accessibility check.** axe through the same fixture: no serious or critical violation. It covers text contrast only; check focus-ring and icon contrast (3 to 1) from the colour values.
3. **Measured review of what the audit does not cover,** with numbers from `getBoundingClientRect()`, not impressions: card and section gaps, control gaps, screen-edge distance, the 1200 px column, centre lines and icon centres, right-aligned numbers, same-role sizes, control sizes at both sizes, text sizes and `tabular-nums` by `getComputedStyle`, overlap on the phone, focus ring and tab order on changed controls. For effects: while a question is open, `document.getAnimations()` shows nothing running in or behind the question card except the countdown and the response to the player's action; a celebration ends within 5 seconds and takes no pointer input.
4. **Screenshots at both sizes, looked at,** and attached to the pull request.
5. **Report** each deviation as screen, measured value, expected value. "No issue found" covers only what was measured or looked at.

When a rule turns out wrong for a real screen, say so in the pull request and propose the change to this file; do not bend the screen or the audit quietly.
