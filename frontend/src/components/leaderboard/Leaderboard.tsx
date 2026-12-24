import React, { useState } from "react";
import LeaderboardTable from "./subcomponents/LeaderboardTable";
import "../../styles/leaderboard.css";
import "../../styles/phone-pages.css";
import { useInitSound } from "../../hooks/useInitSound";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import LeaderboardDropdown from "./subcomponents/LeaderboardDropdown";
import { motion } from "framer-motion";
import { Board, boardPath, resolveBoard } from "./boards";
import { useCategories } from "./useCategories";
import BoardSoundSettings from "./BoardSoundSettings";
import BackLink from "../BackLink";

const headerTitle = ({ gameFormat, mode, category }: Board) => {
  const formatTitle = gameFormat === "classic" ? "Classic" : "Knowledge";
  const modeTitle = mode === "Overall" ? "All Modes" : `${mode} Mode`;
  const categoryTitle =
    category === "Overall" ? "All Categories" : `${category} Category`;
  return `${formatTitle} Game | ${modeTitle} | ${categoryTitle}`;
};

const Leaderboard: React.FC = () => {
  useInitSound("Lobby");
  const [isSoundPopupOpen, setIsSoundPopupOpen] = useState<boolean>(false);

  // The address is the one owner of the selection: Back and Forward change the board with it.
  const params = useParams();
  const navigate = useNavigate();
  const board = resolveBoard(params);
  const { gameFormat, mode, category } = board;
  const categories = useCategories();

  const choose = (change: Partial<Board>) =>
    navigate(boardPath(resolveBoard({ ...board, ...change })));

  const settled =
    params.gameFormat === gameFormat &&
    params.mode === mode &&
    params.category === category;
  if (!settled) return <Navigate to={boardPath(board)} replace />;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="leaderboard-container-full phone-page">
        <BackLink to="/" />
        <h1 className="leaderboard-header">{headerTitle(board)}</h1>

        <LeaderboardDropdown
          gameFormat={gameFormat}
          setGameFormat={(gameFormat) => choose({ gameFormat })}
          mode={mode}
          setMode={(mode) => choose({ mode })}
          category={category}
          setCategory={(category) => choose({ category })}
          categories={categories}
        />

        <LeaderboardTable
          key={boardPath(board)}
          gameFormat={gameFormat}
          mode={mode}
          category={category}
        />

        <BoardSoundSettings
          open={isSoundPopupOpen}
          setOpen={setIsSoundPopupOpen}
        />
      </div>
    </motion.div>
  );
};

export default Leaderboard;
