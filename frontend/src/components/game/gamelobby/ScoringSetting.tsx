import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSelector } from "react-redux";
import type { RootState } from "../../../redux/store";
import ActionButton from "../../ActionButton";
import type { Ruleset } from "../../../types/lobby";
import { rulesetName, rulesetsFor } from "./gameRules";
import "../../../styles/quickdraw.css";

interface ChooserProps {
  chosen: Ruleset;
  lobbyType: string;
  teams: boolean;
  onChoose: (ruleset: Ruleset) => void;
  onClose: () => void;
}

/** One radio per way of scoring; the judged mode is listed only while its judge is on. */
const ScoringOptions: React.FC<{
  labelledBy: string;
  options: { value: Ruleset; name: string; line: string }[];
  judge: boolean;
  picked: Ruleset;
  onPick: (ruleset: Ruleset) => void;
}> = ({ labelledBy, options, judge, picked, onPick }) => (
  <div
    className="scoring-options"
    role="radiogroup"
    aria-labelledby={labelledBy}
  >
    {options
      .filter(({ value }) => judge || value !== "twentyq")
      .map(({ value, name, line }) => (
        <label key={value} className="scoring-option">
          <input
            type="radio"
            name="ruleset"
            value={value}
            checked={picked === value}
            onChange={() => onPick(value)}
          />
          <span className="scoring-tick" aria-hidden="true">
            ✓
          </span>
          <span className="scoring-text">
            <strong>{name}</strong>
            <span>{line}</span>
          </span>
        </label>
      ))}
  </div>
);

/** Every way of scoring with its rule in one line; nothing changes before Choose. */
const ScoringChooser: React.FC<ChooserProps> = ({
  chosen,
  lobbyType,
  teams,
  onChoose,
  onClose
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [picked, setPicked] = useState(chosen);
  const judge = useSelector((state: RootState) => state.lobby.twentyqAvailable);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // Nothing is checked for a stored scoring this build does not know.
    (
      element.querySelector<HTMLInputElement>("input:checked") ??
      element.querySelector("input")!
    ).focus();
    return () => element.close();
  }, []);

  return createPortal(
    <dialog
      ref={dialog}
      className="scoring-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Only the backdrop: the body below fills the dialog's own box.
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="scoring-body">
        <h2 id={titleId}>Scoring</h2>
        <ScoringOptions
          labelledBy={titleId}
          options={rulesetsFor(lobbyType, teams)}
          judge={judge}
          picked={picked}
          onPick={setPicked}
        />
        {!judge && chosen === "twentyq" && (
          <p className="scoring-note">
            The AI judge is off; choose another mode.
          </p>
        )}
        <div className="scoring-buttons">
          <ActionButton variant="plain" onClick={onClose}>
            Cancel
          </ActionButton>
          <ActionButton
            variant="success"
            onClick={() => {
              onChoose(picked);
              onClose();
            }}
          >
            Choose
          </ActionButton>
        </div>
      </div>
    </dialog>,
    document.body
  );
};

interface ScoringSettingProps {
  ruleset: Ruleset | undefined;
  lobbyType: string;
  teams?: boolean;
  disabled: boolean;
  /** Why the server refused this choice. */
  refusal?: string;
  onChoose: (ruleset: Ruleset) => void;
}

/** The scoring field of the lobby settings; it opens the chooser. */
const ScoringSetting: React.FC<ScoringSettingProps> = ({
  ruleset = "points",
  lobbyType,
  teams = false,
  disabled,
  refusal,
  onChoose
}) => {
  const labelId = useId();
  const valueId = useId();
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="game-lobby-settings-item">
        <span id={labelId}>Scoring:</span>
        <button
          type="button"
          id={valueId}
          className="scoring-field"
          aria-labelledby={`${labelId} ${valueId}`}
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          {rulesetName(ruleset)} <span aria-hidden="true">▾</span>
        </button>
      </div>
      {refusal && (
        <p className="scoring-refusal" role="alert">
          <span aria-hidden="true">⚠ </span>
          {refusal}
        </p>
      )}
      {open && (
        <ScoringChooser
          chosen={ruleset}
          lobbyType={lobbyType}
          teams={teams}
          onChoose={onChoose}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

export default ScoringSetting;
