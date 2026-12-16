import React from "react";
import { ICellRendererParams } from "ag-grid-community";
import { Link } from "react-router-dom";
import AvatarLink from "../../AvatarLink";
import type { RowData } from "./useRankedRows";

const MEDALS: Record<number, string> = { 1: "🥇 ", 2: "🥈 ", 3: "🥉 " };

export const RankCell = (params: ICellRendererParams<RowData>) => (
  <strong>
    <span>{MEDALS[params.value] ?? ""}</span>
    {params.value}
  </strong>
);

export const AvatarCell = (params: ICellRendererParams<RowData>) => (
  <AvatarLink
    username={params.data.username}
    picture={params.value}
    alt={`${params.data.username}'s avatar`}
  />
);

/** The signed-in player's own row is marked. */
export const UsernameCell = (
  params: ICellRendererParams<RowData> & { loggedInUser: string }
) => {
  const own = params.value === params.loggedInUser;
  return (
    <Link to={`/profile/${params.data.username}`} style={{ all: "unset" }}>
      <span
        className="username-link"
        style={own ? { fontWeight: "bold", color: "lightblue" } : undefined}
      >
        {params.value} {own ? "(You)" : ""}
      </span>
    </Link>
  );
};
