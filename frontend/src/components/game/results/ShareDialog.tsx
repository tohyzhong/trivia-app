import React, { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import ActionButton from "../../ActionButton";

interface ShareDialogProps {
  text: string;
  /** False when the browser refused the clipboard: the player copies the card by hand. */
  copied: boolean;
  onClose: () => void;
}

/** The card Share made, to read or to copy by hand. */
const ShareDialog: React.FC<ShareDialogProps> = ({ text, copied, onClose }) => {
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
      className="results-dialog"
      aria-labelledby="results-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id="results-dialog-title">{copied ? "Copied" : "Could not copy"}</h2>
      <p>
        {copied
          ? "Paste this card anywhere. It shows no answers."
          : "Select the card and copy it. It shows no answers."}
      </p>
      <p className="results-card-text">{text}</p>
      <ActionButton variant="primary" onClick={onClose}>
        Done
      </ActionButton>
    </dialog>,
    document.body
  );
};

export default ShareDialog;
