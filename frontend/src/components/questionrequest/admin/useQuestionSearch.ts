import { useState } from "react";
import { useLatestTurn } from "../../../hooks/useLatestTurn";
import { api, failureOf } from "../../../utils/api";
import type { Question } from "../questionTypes";

const SEARCH_FAILED = "Failed to search questions.";

/**
 * Searching the questions that already exist, one type at a time. Only the answer to the latest
 * keystroke may change what the screen shows. `onFailure` gets the words for a failed search.
 */
export function useQuestionSearch(onFailure: (message: string) => void) {
  const [mode, setMode] = useState("Classic");
  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<Question[]>([]);
  const startTurn = useLatestTurn();

  const clear = () => {
    startTurn();
    setResults([]);
    setIsSearching(false);
  };

  const search = async (text: string) => {
    setQuery(text);
    if (text.trim() === "") return clear();
    const isLatest = startTurn();
    setIsSearching(true);
    try {
      const found = await api<Question[]>(
        `/api/questions/search-${mode.toLowerCase()}?searchQuery=${encodeURIComponent(text)}`,
        { fallback: SEARCH_FAILED }
      );
      if (isLatest()) setResults(found);
    } catch (error) {
      if (!isLatest()) return;
      setResults([]);
      onFailure(failureOf(error, SEARCH_FAILED));
    } finally {
      if (isLatest()) setIsSearching(false);
    }
  };

  return {
    mode,
    query,
    isSearching,
    results,
    search,
    selectMode: (next: string) => {
      setMode(next);
      setQuery("");
      clear();
    },
    /** The search list shows a question that was just saved or deleted as it now is. */
    replace: (saved: Question) =>
      setResults((prev) => prev.map((q) => (q._id === saved._id ? saved : q))),
    remove: (id: string) =>
      setResults((prev) => prev.filter((q) => q._id !== id))
  };
}
