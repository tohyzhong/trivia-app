export interface Board {
  gameFormat: string;
  mode: string;
  category: string;
}

const GAME_FORMATS = ["classic", "knowledge"];
export const MODES = ["Overall", "Solo", "Versus", "Co-Op"];
// A knowledge board has only these two categories; a classic board has the ones the server lists.
export const KNOWLEDGE_CATEGORIES = ["Overall", "Community"];

const DEFAULT_BOARD: Board = {
  gameFormat: "classic",
  mode: "Overall",
  category: "Overall"
};

export const boardPath = ({ gameFormat, mode, category }: Board) =>
  [gameFormat, mode, category].reduce(
    (path, part) => `${path}/${encodeURIComponent(part)}`,
    "/leaderboard"
  );

/** The board an address stands for: an unknown format or mode gives the default, an unknown knowledge category gives Overall. */
export const resolveBoard = ({
  gameFormat,
  mode,
  category
}: Partial<Board>): Board => {
  if (
    !gameFormat ||
    !mode ||
    !category ||
    !GAME_FORMATS.includes(gameFormat) ||
    !MODES.includes(mode)
  ) {
    return DEFAULT_BOARD;
  }
  if (gameFormat === "knowledge" && !KNOWLEDGE_CATEGORIES.includes(category)) {
    return { gameFormat, mode, category: "Overall" };
  }
  return { gameFormat, mode, category };
};
