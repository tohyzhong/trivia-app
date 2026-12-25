import React, { useState } from "react";
import type { TwentyQState } from "../../../types/lobby";
import { useChatScroll } from "../gamelobby/useChatScroll";
import { VERDICTS } from "./verdicts";

type Line = TwentyQState["asked"][number];

/** The shared log: it follows new lines for a reader at its end, and offers the way there. */
const TwentyQLog: React.FC<{ asked: Line[] }> = ({ asked }) => {
  const { listRef, noteScroll, followNext, atBottom } = useChatScroll<
    Line,
    HTMLUListElement
  >(asked);
  // How many lines there were when the reader left the end; null while they are at it.
  const [leftAt, setLeftAt] = useState<number | null>(null);
  const below = leftAt !== null && asked.length > leftAt;

  return (
    <>
      <ul
        // Kept by name: some browsers drop the list from a list without bullets.
        role="list"
        className="twentyq-log"
        aria-label="Questions asked"
        tabIndex={0}
        ref={listRef}
        onScroll={() => {
          noteScroll();
          setLeftAt(atBottom.current ? null : (leftAt ?? asked.length));
        }}
      >
        {asked.map(({ by, text, answer }, index) => {
          // An answer is null while the judge is asked; a spent slot carries no text.
          const verdict = answer ? VERDICTS[answer] : undefined;
          return (
            // The log only grows, so a line keeps its place.
            <li key={index}>
              <span className="twentyq-question">
                {text ?? "a wrong guess"}
              </span>
              <span className="twentyq-by">{by}</span>
              <span className={`twentyq-answer ${verdict?.look ?? ""}`}>
                {verdict?.word ?? "Asking"}
              </span>
            </li>
          );
        })}
      </ul>
      {below && (
        <button
          type="button"
          className="twentyq-more"
          onClick={() => {
            followNext();
            listRef.current!.scrollTop = listRef.current!.scrollHeight;
            setLeftAt(null);
          }}
        >
          New lines below
        </button>
      )}
    </>
  );
};

export default TwentyQLog;
