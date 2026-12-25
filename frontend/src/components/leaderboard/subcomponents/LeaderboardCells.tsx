import React from "react";
import { ICellRendererParams } from "ag-grid-community";
import { Link } from "react-router-dom";
import LevelTag from "../../LevelTag";
import PlayerLook from "../../cosmetics/PlayerLook";
import type { RowData } from "./useRankedRows";

const MEDALS: Record<number, string> = { 1: "🥇 ", 2: "🥈 ", 3: "🥉 " };

export const RankCell = (params: ICellRendererParams<RowData>) => (
  <strong>
    <span>{MEDALS[params.value] ?? ""}</span>
    {params.value}
  </strong>
);

/**
 * A player's picture, name and title as one, so the aura surrounds the picture. The signed-in
 * player's own row is marked.
 */
export const PlayerCell = (
  params: ICellRendererParams<RowData> & { loggedInUser: string }
) => {
  const own = params.value === params.loggedInUser;
  return (
    <Link to={`/profile/${params.data.username}`} className="plain-link">
      <span className={own ? "username-link own-username" : "username-link"}>
        <PlayerLook
          name={own ? `${params.value} (You)` : String(params.value)}
          badge={params.data}
          picture={params.data.profilePicture}
          // 48 px: the smallest that shows the title's crest, all a phone has of a title.
          size={48}
        />
      </span>
      <LevelTag level={params.data.level} />
    </Link>
  );
};
