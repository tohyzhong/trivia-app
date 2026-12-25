import { useEffect, useRef, useState } from "react";
import type { TwentyQState } from "../../../types/lobby";
import { VERDICTS } from "./verdicts";

const sentence = (text: string, answer: keyof typeof VERDICTS) =>
  `“${text}”: ${VERDICTS[answer].word}`;

/**
 * One line naming the latest answer, for a reader who cannot watch the log: each answer as it
 * arrives, and the one the server gave the player back for a question already asked.
 */
export function useLatestAnswer(asked: TwentyQState["asked"]) {
  const [latest, setLatest] = useState("");
  const seen = useRef<Set<string> | null>(null);
  const say = (text: string, answer: keyof typeof VERDICTS) =>
    setLatest(sentence(text, answer));

  useEffect(() => {
    // A spent slot carries no text: it is not an answer to announce.
    const answered = asked.filter((line) => line.answer && line.text);
    // What was answered before the player looked is not news.
    const news = answered.filter((line) => !seen.current?.has(line.text));
    const last = news[news.length - 1];
    if (seen.current && last) setLatest(sentence(last.text, last.answer!));
    seen.current = new Set(answered.map((line) => line.text));
  }, [asked]);

  return { latest, say };
}
