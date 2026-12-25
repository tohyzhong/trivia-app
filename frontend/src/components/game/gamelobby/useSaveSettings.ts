import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import type { GameSetting } from "../../../types/lobby";
import { api, type ApiError } from "../../../utils/api";
import { maxLivesOf } from "../quiz/livesView";

// Written as "below or above" so an emptied number field (NaN) is left to the server.
const outside = (value: number, min: number, max: number) =>
  value < min || value > max;

// Only Last Meme Standing shows the field, so only there is it judged.
const livesOutside = (settings: GameSetting) =>
  outside(maxLivesOf(settings), 1, 5);

// A lives value left in a lobby of another scoring is never read, and a hidden empty one would fail.
const withoutUnusedLives = ({ lives, ...rest }: GameSetting): GameSetting =>
  rest.ruleset === "lives" ? { ...rest, lives } : rest;

const problemWith = (
  settings: GameSetting,
  gameMode: string
): string | null => {
  if (gameMode === "classic" && settings.categories.length === 0)
    return "Please select at least one category.";
  if (outside(settings.numQuestions, 3, 20))
    return "Number of questions must be between 3 and 20 (inclusive).";
  if (outside(settings.timePerQuestion, 5, 60))
    return "Time per question must be between 5 and 60 (inclusive).";
  if (outside(settings.difficulty, 1, 5))
    return "Difficulty must be between 1 and 5 (inclusive).";
  if (livesOutside(settings))
    return "Lives must be between 1 and 5 (inclusive).";
  if (outside(settings.name.length, 5, 30))
    return "Lobby name must be between 5 and 30 characters (inclusive).";
  return null;
};

/** The question format of a game type such as "coop-classic". */
export const gameModeOf = (gameType: string) => gameType.split("-")[1];

/** Checks the draft, sends it to the lobby of that format and reports the outcome: true if saved. */
export const useSaveSettings = (lobbyId: string, gameMode: string) => {
  const dispatch = useDispatch();
  const report = (errorMessage: string, success = false) =>
    dispatch(setError({ errorMessage, success }));

  return async (
    settings: GameSetting,
    isCommunitySelected: boolean,
    onRefused?: (error: ApiError) => void
  ) => {
    const problem = problemWith(settings, gameMode);
    if (problem) {
      report(problem);
      return false;
    }

    const communityOnly = gameMode === "classic" && isCommunitySelected;
    try {
      await api(
        `/api/${gameMode === "classic" ? "" : gameMode}lobby/updateSettings/${lobbyId}`,
        {
          method: "POST",
          body: {
            gameSettings: communityOnly
              ? { ...withoutUnusedLives(settings), categories: ["Community"] }
              : withoutUnusedLives(settings)
          }
        }
      );
      report("Settings saved successfully.", true);
      return true;
    } catch (error) {
      console.error("Error saving settings:", error);
      report("Error saving settings: " + (error as Error).message);
      onRefused?.(error as ApiError);
      return false;
    }
  };
};
