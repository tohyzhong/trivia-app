import React, { useState } from "react";
import ActionButton from "../ActionButton";
import AnswerCombobox from "../game/quiz/AnswerCombobox";

interface GuessFormProps {
  busy: boolean;
  /** Sends a guess; `accepted` runs once the server has counted it. */
  onGuess: (text: string, accepted: () => void) => void;
}

/** The guess box. It stays usable while a guess is on its way, so it keeps the focus. */
const GuessForm: React.FC<GuessFormProps> = ({ busy, onGuess }) => {
  const [text, setText] = useState("");
  const send = () => {
    const sent = text;
    // What was typed while the guess was on its way stays.
    if (sent.trim())
      onGuess(sent, () => setText((now) => (now === sent ? "" : now)));
  };

  return (
    <div className="daily-guess-form">
      <AnswerCombobox
        label="Your guess"
        placeholder="Search for the meme"
        value={text}
        onChange={setText}
        onSubmit={send}
      />
      <ActionButton variant="success" busy={busy} onClick={send}>
        Guess
      </ActionButton>
    </div>
  );
};

export default GuessForm;
