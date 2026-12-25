import React from "react";
import type { Channel, ChatChannels } from "./useChatChannels";
import "../../../styles/teams.css";

const TABS: [channel: Channel, label: string][] = [
  ["all", "All"],
  ["team", "Team"]
];

/** The choice between the lobby's chat and the reader's team chat. */
const ChatTabs = ({ channel, choose, unread }: ChatChannels) => (
  <div className="chat-tabs" role="group" aria-label="Chat">
    {TABS.map(([id, label]) => (
      <button
        key={id}
        type="button"
        aria-pressed={channel === id}
        aria-label={unread[id] ? `${label}, ${unread[id]} unread` : undefined}
        onClick={() => choose(id)}
      >
        {label}
        {unread[id] > 0 && <span className="tab-badge">{unread[id]}</span>}
      </button>
    ))}
  </div>
);

export default ChatTabs;
