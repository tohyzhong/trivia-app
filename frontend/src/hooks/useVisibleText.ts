import { useSelector } from "react-redux";
import { RootState } from "../redux/store";
import { maskText } from "../utils/textSafety";

/** The text as the player wants to see it: masked unless "Show Profanities" is on. */
export function useVisibleText(): (text: string) => string {
  const showProfanity = useSelector(
    (state: RootState) => state.soundSettings.profanityEnabled
  );
  return (text) => (showProfanity ? text : maskText(text));
}
