import { useState } from "react";
import type { Ruleset } from "../../../types/lobby";
import { NO_MESSAGE, type ApiError } from "../../../utils/api";
import { UNFIT_MESSAGE, rulesetName } from "./gameRules";

/**
 * The server's refusal of a new scoring choice, shown for as long as that choice is the drafted
 * one. A refused save that changed the scoring is taken to be about it, however it is worded.
 */
export const useScoringRefusal = (
  drafted: Ruleset | undefined,
  saved: Ruleset | undefined
) => {
  const [refused, setRefused] = useState<{
    ruleset: Ruleset | undefined;
    message: string;
  }>();

  return {
    refusal:
      refused && refused.ruleset === drafted ? refused.message : undefined,
    forget: () => setRefused(undefined),
    note: ({ status, message }: ApiError) => {
      if (status === 400 && rulesetName(drafted) !== rulesetName(saved)) {
        setRefused({
          ruleset: drafted,
          message: message === NO_MESSAGE ? UNFIT_MESSAGE : message
        });
      }
    }
  };
};
