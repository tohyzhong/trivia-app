import React, { useId, useLayoutEffect, useRef, useState } from "react";

interface StaleQuestionPopupProps {
  /** Given while an editor holds text for the question: reloading drops that text. */
  onReload?: () => void;
  onClose: () => void;
}

/** A save or approval was refused because the question changed. What was typed stays. */
const StaleQuestionPopup: React.FC<StaleQuestionPopupProps> = ({
  onReload,
  onClose
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opener] = useState(() => document.activeElement as HTMLElement);
  const titleId = useId();
  const textId = useId();

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector<HTMLElement>(".approve-button")!.focus();
    return () => element.close();
  }, []);

  // Closed before the focus moves: closing moves the focus by itself.
  const leave = (focusOn: HTMLElement | null) => {
    dialog.current!.close();
    focusOn?.focus();
    onClose();
  };

  return (
    <dialog
      ref={dialog}
      className="manual-category-popup"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={textId}
      onCancel={(event) => {
        event.preventDefault();
        leave(opener);
      }}
    >
      <h3 id={titleId}>This question was changed</h3>
      <p id={textId}>
        {onReload
          ? "Nothing was saved. Reload the question and discard what you typed, or close this to copy your text first."
          : "Nothing was saved. The stored version is shown now; check it and try again."}
      </p>
      <div className="popup-actions">
        {onReload && (
          <button
            type="button"
            className="reject-button"
            onClick={() => {
              onReload();
              // The button that saved goes with the editor.
              leave(document.getElementById("question-details"));
            }}
          >
            Reload question
          </button>
        )}
        <button
          type="button"
          className="approve-button"
          onClick={() => leave(opener)}
        >
          {onReload ? "Close to copy my text" : "Close"}
        </button>
      </div>
    </dialog>
  );
};

export default StaleQuestionPopup;
