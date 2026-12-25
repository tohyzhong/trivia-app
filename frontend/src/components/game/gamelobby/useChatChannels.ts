import { useState } from "react";
import type { ChatMessage, Squads } from "../../../types/lobby";
import { useUnreadChat } from "./useUnreadChat";

export type Channel = "all" | "team";

/** The team chat of a running teams match, for a reader on one of its teams. */
export interface TeamLines {
  squads?: Squads;
  messages?: ChatMessage[] | null;
}

const linesFor = ({ squads, messages }: TeamLines, reader: string) =>
  messages && Object.values(squads ?? {}).some((of) => of.includes(reader))
    ? messages
    : undefined;

/** Which chat is on screen and what is unread in each; `visible` says the chat is on screen. */
export const useChatChannels = (
  all: ChatMessage[],
  teamLines: TeamLines,
  reader: string,
  visible: boolean
) => {
  const team = linesFor(teamLines, reader);
  const [picked, choose] = useState<Channel>("all");
  const channel: Channel = team ? picked : "all";
  const unread = {
    all: useUnreadChat(all, reader, visible && channel === "all"),
    team: useUnreadChat(team ?? [], reader, visible && channel === "team")
  };
  return {
    channel,
    choose,
    tabbed: team !== undefined,
    lines: channel === "team" ? team! : all,
    unread
  };
};

export type ChatChannels = ReturnType<typeof useChatChannels>;
