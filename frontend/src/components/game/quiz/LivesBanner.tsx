import React from "react";
import { useSelector } from "react-redux";
import type { RootState } from "../../../redux/store";
import type { PlayerState } from "../../../types/lobby";
import { useIsPhone } from "../../../hooks/useIsPhone";
import { isOut, isSudden, roundLabel } from "./livesView";
import "../../../styles/lives.css";

interface LivesBannerProps {
  playerStates: Record<string, PlayerState>;
  round: number;
  rounds: number;
}

/**
 * A phone keeps the hearts in the scores sheet, so it reads here the player's own lives, or how
 * many are left once that is what matters.
 */
const Status = ({ playerStates, round, rounds }: LivesBannerProps) => {
  const me = useSelector((state: RootState) => state.user.username);
  const phone = useIsPhone();
  const mine = playerStates[me];

  // Only a Last Meme Standing match gives lives.
  if (!phone || mine?.lives === undefined) return null;
  const stillIn = Object.values(playerStates).filter((player) => !player.out);
  return (
    <p className="lives-status">
      {mine.out || isSudden(round, rounds)
        ? `Still in: ${stillIn.length}`
        : `Lives ${mine.lives}`}
    </p>
  );
};

/** Tells a player who is out that they are, and those still in that it is sudden death. */
const Notice: React.FC<LivesBannerProps> = ({
  playerStates,
  round,
  rounds
}) => {
  const me = useSelector((state: RootState) => state.user.username);

  if (isOut(playerStates, me)) {
    return (
      <p className="round-waiting lives-banner" role="status">
        <span className="place-badge">out</span>
        <span>You are out. You can watch and chat.</span>
      </p>
    );
  }
  if (!isSudden(round, rounds)) return null;
  return (
    <p className="round-waiting lives-banner" role="status">
      <span>
        {roundLabel(round, rounds)}: if somebody is right and you are not, you
        are out.
      </span>
    </p>
  );
};

const LivesBanner: React.FC<LivesBannerProps> = (props) => (
  <>
    <Status {...props} />
    <Notice {...props} />
  </>
);

export default LivesBanner;
