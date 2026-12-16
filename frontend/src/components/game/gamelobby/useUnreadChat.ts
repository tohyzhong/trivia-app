import { useState } from "react";
import type { ChatMessage } from "../../../types/lobby";

const keyOf = ({ sender, timestamp, message }: ChatMessage) =>
  `${sender} ${timestamp} ${message}`;

/** How many messages other players sent since the chat was last open. */
export const useUnreadChat = (
  messages: ChatMessage[],
  reader: string,
  open: boolean
) => {
  const fromOthers = messages
    .filter((message) => !message.system && message.sender !== reader)
    .map(keyOf);
  const last = fromOthers[fromOthers.length - 1];
  const [seen, setSeen] = useState(last);
  if (open && seen !== last) setSeen(last);
  // The history is trimmed at the front: with the last line seen gone, all that is left is newer.
  return open ? 0 : fromOthers.length - 1 - fromOthers.lastIndexOf(seen ?? "");
};
