import React, { useLayoutEffect, useRef, useState } from "react";
import { useVisibleText } from "../../../hooks/useVisibleText";
import type { CrowdRevealRow } from "../../../types/lobby";
import { CROWD_TIER_NAMES } from "../gamelobby/gameRules";

const RevealRow: React.FC<{ row: CrowdRevealRow; user: string }> = ({
  row: { name, tier, points, players },
  user
}) => {
  const visibleText = useVisibleText();
  const unlisted = tier === null;

  return (
    <li className={`crowd-row${unlisted ? " crowd-unlisted" : ""}`}>
      <span className="crowd-answer">
        <span>{visibleText(name)}</span>
        {players.includes(user) && <span className="crowd-badge">You</span>}
        {unlisted && <span className="crowd-badge">Not on the list</span>}
      </span>
      <span className="crowd-tier">
        {tier === null ? "Not listed" : CROWD_TIER_NAMES[tier]}
      </span>
      <span className="crowd-number">
        {players.length}
        <span className="crowd-unit">
          {players.length === 1 ? " player" : " players"}
        </span>
      </span>
      <span className="crowd-number crowd-points">
        {unlisted ? points : `+${points}`}
      </span>
    </li>
  );
};

/** Each answer the round's players gave, with its tier, how many gave it and what it paid. */
const CrowdReveal: React.FC<{ rows: CrowdRevealRow[]; user: string }> = ({
  rows,
  user
}) => {
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [scrolls, setScrolls] = useState(false);

  // The answer box closes with the round, and its focus would be lost to the page.
  useLayoutEffect(() => {
    if (document.activeElement === document.body) {
      heading.current?.focus({ preventScroll: true });
    }
  }, []);
  // shortcut: measured when the rows arrive, not on a window resize; observe the box if it shows.
  useLayoutEffect(() => {
    const element = box.current!;
    setScrolls(element.scrollHeight > element.clientHeight);
  }, [rows]);

  return (
    <div
      ref={box}
      className="crowd-reveal"
      // A tab stop only for a long list, so that a keyboard can scroll it.
      {...(scrolls && {
        role: "group",
        "aria-label": "Round answers",
        tabIndex: 0
      })}
    >
      <h3 ref={heading} className="crowd-hidden" tabIndex={-1}>
        Round answers
      </h3>
      {rows.length === 0 ? (
        <p className="crowd-hint">Nobody answered this prompt.</p>
      ) : (
        <>
          <div className="crowd-row crowd-heading" aria-hidden="true">
            <span>Answer</span>
            <span>Tier</span>
            <span className="crowd-number">Players</span>
            <span className="crowd-number">Points</span>
          </div>
          <ul aria-label="Answers">
            {rows.map((row) => (
              <RevealRow
                key={`${row.tier} ${row.name}`}
                row={row}
                user={user}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export default CrowdReveal;
