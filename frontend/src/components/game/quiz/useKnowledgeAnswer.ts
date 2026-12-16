import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { resetHintRevealed } from "../../../redux/lobbySlice";
import type { OwnSelection } from "../../../types/lobby";
import { useSubmitAnswer } from "./submitAnswer";

/** The text in the answer box and its placeholder (a new round resets them, a hint fills them in), and its sending. */
export function useKnowledgeAnswer({
  lobbyId,
  currentQuestion,
  optionSelected,
  onOwnSelection,
  inputsDisabled
}: {
  lobbyId: string;
  currentQuestion: number;
  optionSelected: string;
  onOwnSelection: (selection: OwnSelection) => void;
  inputsDisabled: boolean;
}) {
  const dispatch = useDispatch();
  const [answerInput, setAnswerInput] = useState<string>(optionSelected);
  const [placeholder, setPlaceholder] = useState<string>("Meme Name");

  // A new round starts with the typed answer the server holds for it (none), and no hint.
  // Adjusted while rendering: only a change of round or of hint may overwrite what is typed.
  const [round, setRound] = useState(currentQuestion);
  if (round !== currentQuestion) {
    setRound(currentQuestion);
    setPlaceholder("Meme Name");
    setAnswerInput(optionSelected);
  }
  useEffect(() => {
    dispatch(resetHintRevealed());
  }, [currentQuestion, dispatch]);

  // Hint revelation
  const hint = useSelector((state: RootState) => state.lobby.hintRevealed);
  // Starts empty, so a hint already revealed when the box appears is filled in too.
  const [seenHint, setSeenHint] = useState<typeof hint>();
  if (seenHint !== hint) {
    setSeenHint(hint);
    if (typeof hint === "string" && hint.length !== 0 && !inputsDisabled) {
      setPlaceholder(hint + "...");
      setAnswerInput(hint);
    }
  }

  // Sending Answer
  // The server stores the typed answer trimmed, so the comparisons use the trimmed text.
  const typed = answerInput.trim();
  const canConfirm =
    !inputsDisabled && optionSelected !== typed && typed !== "";
  const submitAnswer = useSubmitAnswer(
    lobbyId,
    currentQuestion,
    onOwnSelection
  );
  const sendAnswer = async () => {
    if (!canConfirm) return;

    await submitAnswer(answerInput);
  };

  return {
    answerInput,
    setAnswerInput,
    placeholder,
    typed,
    canConfirm,
    sendAnswer
  };
}
