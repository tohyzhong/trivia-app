import React from "react";
import PlayerLook from "../../cosmetics/PlayerLook";
import { badgeIn, type Badge, type Members } from "../../cosmetics/badge";
import { useIsPhone } from "../../../hooks/useIsPhone";
import type { MatchResult } from "../../../types/lobby";

const ORDINALS = ["1st", "2nd", "3rd"];

/**
 * The places the server sent; without them, highest score first, where players level on score share
 * a place and the next one is skipped.
 */
const ranked = (results: Record<string, MatchResult>) => {
  const players = Object.entries(results).sort(
    ([, a], [, b]) => (a.place ?? 0) - (b.place ?? 0) || b.score - a.score
  );
  return players.map(([name, result]) => ({
    name,
    ...result,
    place:
      result.place ??
      1 + players.filter(([, other]) => other.score > result.score).length
  }));
};

type Player = ReturnType<typeof ranked>[number];

const percent = ({ correct, played }: MatchResult["accuracy"]) =>
  played ? Math.round((100 * correct) / played) : 0;

/** Every player in one of the top three places, the leader in the middle. */
const Podium = ({
  players,
  members
}: {
  players: Player[];
  members: Members;
}) => {
  const [first, second, ...rest] = players.filter(({ place }) => place <= 3);
  return (
    <ul className="results-podium" aria-label="Podium">
      {[second, first, ...rest]
        .filter(Boolean)
        .map(({ name, score, place }) => (
          <li key={name}>
            <span className="results-name">
              <PlayerLook
                name={name}
                badge={badgeIn(members?.[name])}
                plate={false}
              />
            </span>
            <span className="results-number">{score}</span>
            <span className={`results-step place-${place}`}>
              {ORDINALS[place - 1]}
            </span>
          </li>
        ))}
    </ul>
  );
};

const FIGURES = ["Score", "Accuracy", "Best streak", "Coins"];

/** One player's line. The short labels are only drawn: the column headings name each figure. */
const StandingRow = ({
  player,
  picture,
  badge,
  size
}: {
  player: Player;
  picture: string;
  badge: Badge;
  /** The picture's size; none on a phone, whose lines have no room for one. */
  size: number | undefined;
}) => (
  <div className="results-row" role="row">
    <span className="results-place" role="cell">
      {player.place}
    </span>
    <span className="results-player">
      {/* The label keeps the header to the name: the picture and title say their own. */}
      <span
        className="results-who results-name"
        role="rowheader"
        aria-label={player.name}
      >
        <PlayerLook
          name={player.name}
          badge={badge}
          picture={picture}
          size={size}
        />
      </span>
      <span className="results-number results-score" role="cell">
        {player.score}
      </span>
      <span className="results-stats">
        <span className="results-number" role="cell">
          <span className="results-label" aria-hidden="true">
            Accuracy{" "}
          </span>
          {percent(player.accuracy)}%
        </span>
        <span className="results-number" role="cell">
          <span className="results-label" aria-hidden="true">
            Streak{" "}
          </span>
          {player.bestStreak}
        </span>
        <span className="results-number" role="cell">
          +{player.coins}
          <span className="results-label" aria-hidden="true">
            {" "}
            coins
          </span>
        </span>
      </span>
    </span>
  </div>
);

interface StandingsProps {
  results: Record<string, MatchResult>;
  profilePictures: { [username: string]: string };
  /** The lobby's members, for what each one wears; one who has left is shown plain. */
  members: Members;
}

/** The podium, then one line for each player of the match. */
const Standings: React.FC<StandingsProps> = ({
  results,
  profilePictures,
  members
}) => {
  const players = ranked(results);
  const size = useIsPhone() ? undefined : 40;
  return (
    <>
      <Podium players={players} members={members} />
      {/* A grid with table roles: a phone lays each row out as a block of its own. */}
      <div className="results-table" role="table" aria-label="Final standings">
        <div className="results-row results-head" role="row">
          <span className="results-hidden" role="columnheader">
            Place
          </span>
          <span className="results-player-head" role="columnheader">
            Player
          </span>
          {FIGURES.map((figure) => (
            <span key={figure} className="results-number" role="columnheader">
              {figure}
            </span>
          ))}
        </div>
        <div className="results-body" role="rowgroup">
          {players.map((player) => (
            <StandingRow
              key={player.name}
              player={player}
              picture={profilePictures[player.name]}
              badge={badgeIn(members?.[player.name])}
              size={size}
            />
          ))}
        </div>
      </div>
    </>
  );
};

export default Standings;
