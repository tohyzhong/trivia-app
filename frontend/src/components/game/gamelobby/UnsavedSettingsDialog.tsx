import React, { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import ActionButton from "../../ActionButton";
import type { SettingsChange } from "./useSettingsDraft";

interface UnsavedSettingsDialogProps {
  changes: SettingsChange[];
  /** A save or a start is running: every button waits for it. */
  busy: boolean;
  onSave: () => void;
  onUndo: () => void;
  onKeep: () => void;
}

/** Asks the host what to do with settings that are not saved, before a match starts. */
const UnsavedSettingsDialog: React.FC<UnsavedSettingsDialogProps> = ({
  changes,
  busy,
  onSave,
  onUndo,
  onKeep
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const textId = useId();
  // Escape and the backdrop wait too: a save that is under way still starts the match.
  const keep = () => {
    if (!busy) onKeep();
  };

  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement as HTMLElement | null;
    // Modal, so the browser keeps focus inside.
    element.showModal();
    // Not on the first button: Enter held on Start would repeat into it and save and start.
    element.querySelector<HTMLElement>(".keep-editing")!.focus();
    return () => {
      element.close();
      // After the page has redrawn: a button that waited for the save is enabled again.
      queueMicrotask(() => opener?.focus());
    };
  }, []);

  // Beside the page, not in the panel: it lies over the page and is no part of its layout.
  return createPortal(
    <dialog
      ref={dialog}
      className="unsaved-dialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      onCancel={(event) => {
        event.preventDefault();
        keep();
      }}
      // Only the backdrop: the body below fills the dialog's own box.
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        // Or the press would take focus away again after the dialog has handed it back.
        event.preventDefault();
        keep();
      }}
    >
      <div className="unsaved-body">
        <h2 id={titleId}>You have unsaved settings</h2>
        <p id={textId}>These changes are not part of the lobby yet:</p>
        <ul>
          {changes.map(({ label, saved, draft }) => (
            <li key={label}>
              {label}:{" "}
              <strong>
                {saved || "empty"} to {draft || "empty"}
              </strong>
            </li>
          ))}
        </ul>
        <div className="unsaved-buttons">
          <ActionButton variant="success" busy={busy} onClick={onSave}>
            Save and start
          </ActionButton>
          <ActionButton variant="primary" busy={busy} onClick={onUndo}>
            Undo and start
          </ActionButton>
          <ActionButton
            variant="plain"
            className="keep-editing"
            busy={busy}
            onClick={onKeep}
          >
            Keep editing
          </ActionButton>
        </div>
      </div>
    </dialog>,
    document.body
  );
};

export default UnsavedSettingsDialog;
