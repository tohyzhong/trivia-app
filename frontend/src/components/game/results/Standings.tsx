import React from "react";
import { useIsPhone } from "../../../hooks/useIsPhone";
import { pictureProps } from "../../../utils/pictureSrc";
import type { MatchResult } from "../../../types/lobby";

const ORDINALS = ["1st", "2nd", "3rd"];

/** Highest score first; players level on score share a place, and the next one is skipped. */
const ranked = (results: Record<string, MatchResult>) => {
  const players = Object.entries(results).sort(
    ([, a], [, b]) => b.score - a.score
  );
  return players.map(([name, result]) => ({
    name,
    ...result,
    place: 1 + players.filter(([, other]) => other.score > result.score).length
  }));
};

type Player = ReturnType<typeof ranked>[number];

const percent = ({ correct, played }: MatchResult["accuracy"]) =>
  played ? Math.round((100 * correct) / played) : 0;

/** Every player in one of the top three places, the leader in the middle. */
const Podium = ({ players }: { players: Player[] }) => {
  const [first, second, ...rest] = players.filter(({ place }) => place <= 3);
  return (
    <ul className="results-podium" aria-label="Podium">
      {[second, first, ...rest]
        .filter(Boolean)
        .map(({ name, score, place }) => (
          <li key={name}>
            <span className="results-name">{name}</span>
            <span className="results-number">{score}</span>
            <span className={`results-step place-${place}`}>
              {ORDINALS[place - 1]}
            </span>
          </li>
        ))}
    </ul>
  );
};

interface StandingsProps {
  results: Record<string, MatchResult>;
  profilePictures: { [username: string]: string };
}

/** The podium, then one line for each player of the match. */
const Standings: React.FC<StandingsProps> = ({ results, profilePictures }) => {
  const players = ranked(results);
  // "Best" would push one player's figures onto a second line of a phone.
  const streak = useIsPhone() ? "Streak " : "Best streak ";
  return (
    <>
      <Podium players={players} />
      <div className="results-table">
        {/* Each value below carries its own label; these only head the columns. */}
        <div className="results-row results-head" aria-hidden="true">
          <span>Player</span>
          <span className="results-number">Score</span>
          <span className="results-number">Accuracy</span>
          <span className="results-number">Best streak</span>
          <span className="results-number">Coins</span>
        </div>
        <ul aria-label="Final standings">
          {players.map((player) => (
            <li key={player.name} className="results-row">
              <span className="results-place">{player.place}</span>
              <img {...pictureProps(profilePictures[player.name])} alt="" />
              <span className="results-player">
                <span className="results-name">{player.name}</span>
                <span className="results-number results-score">
                  <span className="results-hidden">Score </span>
                  {player.score}
                </span>
                <span className="results-stats">
                  <span className="results-number">
                    <span className="results-label">Accuracy </span>
                    {percent(player.accuracy)}%
                  </span>
                  <span className="results-number">
                    <span className="results-label">{streak}</span>
                    {player.bestStreak}
                  </span>
                  <span className="results-number">
                    +{player.coins}
                    <span className="results-label"> coins</span>
                  </span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
};

export default Standings;
