import React from "react";
import AnswerCombobox from "./AnswerCombobox";

interface KnowledgeAnswerInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  disabled: boolean;
  // Typed text the server does not hold yet: the Confirm button is live only then.
  canConfirm: boolean;
  className: string;
}

/** The typed answer with its suggestions, and the Confirm button that stores it. */
const KnowledgeAnswerInput: React.FC<KnowledgeAnswerInputProps> = ({
  value,
  onChange,
  onSubmit,
  placeholder,
  disabled,
  canConfirm,
  className
}) => (
  <div className="knowledge-question-input">
    <AnswerCombobox
      label="Your answer"
      className={className}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      onSubmit={onSubmit}
      disabled={disabled}
    />

    <button
      className={canConfirm ? "confirm-button" : "confirm-button disabled"}
      aria-disabled={!canConfirm}
      onClick={onSubmit}
    >
      Confirm
    </button>
  </div>
);

export default KnowledgeAnswerInput;
