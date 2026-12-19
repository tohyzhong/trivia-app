import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IoClose } from "react-icons/io5";
import ActionButton from "../ActionButton";
import { playClickSound } from "../../utils/soundManager";
import "../../styles/first-visit.css";

/** Set in this browser once the cards have been closed. */
const SEEN_KEY = "howToPlaySeen";

const CARDS = [
  ["Pick a mode", "Play solo, or with friends."],
  ["Answer fast", "Quicker answers score more."],
  ["Share the result", "Copy it and send it on."]
];

// A store that cannot be read counts as seen: the cards could never be remembered as closed.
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
    // The store is full or blocked: the cards show again on the next visit.
  }
};

const HowToPlayDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const dialog = useRef<HTMLDialogElement>(null);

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
      <ol className="how-to-play-cards">
        {CARDS.map(([title, text], index) => (
          <li key={title}>
            <span className="how-to-play-step" aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <ActionButton variant="success" onClick={onClose}>
        Got it
      </ActionButton>
    </dialog>,
    document.body
  );
};

/** Three cards on the first visit to the game page, until the player closes them. */
const HowToPlay: React.FC = () => {
  const [open, setOpen] = useState(() => !isSeen());

  const close = () => {
    playClickSound();
    setOpen(false);
    markSeen();
  };

  return open ? <HowToPlayDialog onClose={close} /> : null;
};

export default HowToPlay;
