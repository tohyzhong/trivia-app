import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { IoClose } from "react-icons/io5";
import ActionButton from "../ActionButton";
import { playClickSound } from "../../utils/soundManager";
import { multiplayerSubmodes, soloSubmodes } from "./gameModes";
import { gameDescription, modeDisplayName } from "./gamelobby/gameRules";
import "../../styles/first-visit.css";

/** Set in this browser once the dialog has been closed. */
const SEEN_KEY = "howToPlaySeen";

interface HowToPlayEntry {
  gameType: string;
  tab: string;
  goal: string;
  controls: string[];
  scoring: string[];
}

// One tab per real mode, from the same definitions the game uses: the goal from the
// submode list, the rest from the rules text generated for that game type.
const ENTRIES: HowToPlayEntry[] = [...soloSubmodes, ...multiplayerSubmodes]
  .filter((submode) => gameDescription(submode.gameType) !== null)
  .map((submode) => {
    const description = gameDescription(submode.gameType)!;
    const answering = description.rules[0].includes("Enter your answer")
      ? description.rules.slice(0, 2)
      : description.rules.slice(0, 1);
    return {
      gameType: submode.gameType,
      tab: modeDisplayName(submode.gameType),
      goal: submode.description,
      controls: answering,
      scoring: description.rules.slice(answering.length)
    };
  });

// A store that cannot be read counts as seen: the dialog could never be remembered as closed.
const isSeen = () => {
  try {
    return !!localStorage.getItem(SEEN_KEY);
  } catch {
    return true;
  }
};

const markSeen = () => {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // The store is full or blocked: the dialog shows again on the next visit.
  }
};

const PANEL_ID = "how-to-play-panel";

// Standard horizontal tablist: one reachable tab, arrows move focus and selection.
const ModeTabs: React.FC<{
  selected: string;
  onSelect: (gameType: string) => void;
}> = ({ selected, onSelect }) => {
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const select = (index: number) => {
    onSelect(ENTRIES[index].gameType);
    tabs.current[index]?.focus();
  };

  const handleKey = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    const last = ENTRIES.length - 1;
    const next: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last
    };
    if (!(event.key in next)) return;
    event.preventDefault();
    select(next[event.key]);
  };

  return (
    <div className="how-to-play-tabs" role="tablist" aria-label="Game modes">
      {ENTRIES.map((candidate, index) => (
        <button
          key={candidate.gameType}
          ref={(element) => {
            tabs.current[index] = element;
          }}
          type="button"
          role="tab"
          id={`how-to-play-tab-${candidate.gameType}`}
          aria-selected={candidate.gameType === selected}
          aria-controls={PANEL_ID}
          tabIndex={candidate.gameType === selected ? 0 : -1}
          className="how-to-play-tab"
          onClick={() => onSelect(candidate.gameType)}
          onKeyDown={(event) => handleKey(event, index)}
        >
          {candidate.tab}
        </button>
      ))}
    </div>
  );
};

const HowToPlayDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(ENTRIES[0].gameType);
  const entry =
    ENTRIES.find((candidate) => candidate.gameType === selected) ?? ENTRIES[0];

  // Modal, so the browser keeps focus inside; closed before removal, so it hands focus back.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return createPortal(
    <dialog
      ref={dialog}
      className="how-to-play"
      aria-labelledby="how-to-play-title"
      // Opened from the phone menu, the keys would reach the menu too: Escape would close both.
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="how-to-play-head">
        <h2 id="how-to-play-title">How to play</h2>
        <button
          type="button"
          className="how-to-play-close"
          aria-label="Close"
          onClick={onClose}
        >
          <IoClose aria-hidden="true" />
        </button>
      </div>
      <ModeTabs selected={selected} onSelect={setSelected} />
      <div
        role="tabpanel"
        id={PANEL_ID}
        aria-labelledby={`how-to-play-tab-${entry.gameType}`}
        tabIndex={0}
      >
        <h3>{entry.tab}</h3>
        <p>{entry.goal}</p>
        <h3>How to answer</h3>
        <ul>
          {entry.controls.map((control) => (
            <li key={control}>{control}</li>
          ))}
        </ul>
        <h3>Scoring</h3>
        <ul>
          {entry.scoring.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </div>
      <ActionButton variant="success" onClick={onClose}>
        Got it
      </ActionButton>
    </dialog>,
    document.body
  );
};

/** Whether the dialog is open; closing it by any way counts as having seen it. */
const useCards = (openAtFirst: () => boolean) => {
  const [open, setOpen] = useState(openAtFirst);

  const close = () => {
    playClickSound();
    setOpen(false);
    markSeen();
  };

  return { open, setOpen, close };
};

/** The navigation's way back to the dialog, on any page. */
export const HowToPlayEntry: React.FC = () => {
  const { open, setOpen, close } = useCards(() => false);

  return (
    <>
      <button
        type="button"
        className="how-to-play-entry"
        onClick={(event) => {
          // Not every browser focuses a pressed button, and the dialog hands the focus back to
          // whatever had it.
          event.currentTarget.focus();
          setOpen(true);
        }}
      >
        How to play
      </button>
      {open && <HowToPlayDialog onClose={close} />}
    </>
  );
};

/** On the first visit to the game page only, never over the home page. */
const HowToPlay: React.FC = () => {
  const { pathname } = useLocation();
  const { open, close } = useCards(
    () => pathname.startsWith("/play") && !isSeen()
  );

  return open ? <HowToPlayDialog onClose={close} /> : null;
};

export default HowToPlay;
