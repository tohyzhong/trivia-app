import express from "express";
import { BADGE_FIELDS, badgeOf } from "../game/playerBadge.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { listedCategories } from "../utils/categories.js";
import { isPathSafe, schemas, validate } from "../utils/validate.js";

const router = express.Router();

const TOP_PLAYERS = 100;
// Players tied with the last of the top are all listed, up to this many.
const MAX_TIED = 300;
// The buckets every format has; classic also has one per category of the question bank.
const SHARED_CATEGORIES = ["overall", "Community"];

const statPath = ({ gameFormat, mode, category }) =>
  `leaderboardStats.${gameFormat}.${mode}.${category}`;

// The players of one board that hold `condition` as their value of the ranked statistic.
const boardPlayers = (board, condition) =>
  Profile.find({
    username: { $nin: board.banned },
    [`${statPath(board)}.${board.sort}`]: condition
  })
    .select({
      _id: 0,
      username: 1,
      profilePicture: 1,
      [statPath(board)]: 1,
      ...BADGE_FIELDS
    })
    .lean();

/**
 * The best players of one board: players with a positive value of the ranked statistic, banned
 * players left out, highest first. The filter and the sort share one path, so the wildcard
 * index on the stats serves both.
 */
export const leaderboardQuery = (board) =>
  boardPlayers(board, { $gt: 0 })
    .sort({ [`${statPath(board)}.${board.sort}`]: -1 })
    .limit(TOP_PLAYERS);

const boardCategories = async (gameFormat) =>
  gameFormat === "classic"
    ? [...SHARED_CATEGORIES, ...(await listedCategories()).filter(isPathSafe)]
    : SHARED_CATEGORIES;

const statsOf = (player, { gameFormat, mode, category }) =>
  player.leaderboardStats[gameFormat][mode][category];

// The top players, plus every other player tied with the last of them.
async function topWithTies(board) {
  const top = await leaderboardQuery(board);
  if (top.length < TOP_PLAYERS) return top;

  const lastValue = statsOf(top[top.length - 1], board)[board.sort];
  const tied = await boardPlayers(board, lastValue).limit(MAX_TIED);
  const listed = new Set(top.map((player) => player.username));
  return [...top, ...tied.filter((player) => !listed.has(player.username))];
}

// Equal values share a rank and the next value takes the next rank.
function toRows(players, board) {
  const withMatches = SHARED_CATEGORIES.includes(board.category);
  let rank = 0;
  let previous;
  return players.map((player) => {
    const stats = statsOf(player, board);
    if (stats[board.sort] !== previous) {
      rank += 1;
      previous = stats[board.sort];
    }
    const row = {
      username: player.username,
      profilePicture: player.profilePicture,
      ...badgeOf(player),
      correctAnswer: stats.correct || 0,
      totalAnswer: stats.total || 0,
      rank
    };
    return withMatches
      ? {
          ...row,
          wonMatches: stats.wonMatches || 0,
          totalMatches: stats.totalMatches || 0,
          score: stats.score || 0
        }
      : row;
  });
}

// Fetch unique categories for leaderboard dropdown rendering
router.get("/categories", async (req, res) => {
  try {
    res.json((await listedCategories()).filter(isPathSafe));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load categories" });
  }
});

router.get(
  "/stats",
  validate({ query: schemas.leaderboardStats }),
  async (req, res) => {
    const { gameFormat, mode, category, sort = "correct" } = req.query;
    try {
      if (!(await boardCategories(gameFormat)).includes(category)) {
        return res.status(400).json({ message: "Unknown category." });
      }

      const banned = await User.distinct("username", { gameBan: true });
      const board = { gameFormat, mode, category, sort, banned };
      res.json(toRows(await topWithTies(board), board));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Failed to load stats" });
    }
  }
);

export default router;
