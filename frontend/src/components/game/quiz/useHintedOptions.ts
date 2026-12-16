import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { resetHintRevealed } from "../../../redux/lobbySlice";

/** The options a bought hint has ruled out in this round, as 1-based numbers. */
export function useHintedOptions(currentQuestion: number): number[] {
  const hintRevealedOptionsCheck = useSelector(
    (state: RootState) => state.lobby.hintRevealed
  );
  const hinted: number[] = Array.isArray(hintRevealedOptionsCheck)
    ? hintRevealedOptionsCheck
    : [];
  const dispatch = useDispatch();

  // A new round starts with no hint revealed.
  useEffect(() => {
    dispatch(resetHintRevealed());
  }, [currentQuestion, dispatch]);

  return hinted;
}
