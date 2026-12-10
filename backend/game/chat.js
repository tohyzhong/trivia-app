export const MAX_CHAT_MESSAGES = 100;
const CONNECT_ANNOUNCE_INTERVAL_MS = 60 * 1000;

// Every chatMessages write keeps only the newest MAX_CHAT_MESSAGES entries.
export const boundedChatPush = (message) => ({
  $each: [message],
  $slice: -MAX_CHAT_MESSAGES
});

// The same bound for a write that is an aggregation pipeline, where `$push` is not available.
export const boundedChatPipeline = (message) => ({
  $slice: [
    { $concatArrays: [{ $ifNull: ["$chatMessages", []] }, [message]] },
    -MAX_CHAT_MESSAGES
  ]
});

// A line the game itself writes. Only these carry `system: true`: a player's message never does,
// whatever the player is called, so clients tell the two apart by the flag alone.
export const systemLine = (message, timestamp = new Date()) => ({
  sender: "System",
  system: true,
  message,
  timestamp
});

// Matches a lobby whose "connected" line for `username` is due: none yet, or the last one is
// older than the interval. The time is kept in the lobby document, so every API instance agrees.
export const connectAnnounceDue = (username, now) => {
  const key = `connectAnnounced.${username}`;
  return {
    $or: [
      { [key]: { $exists: false } },
      {
        [key]: { $lte: new Date(now.getTime() - CONNECT_ANNOUNCE_INTERVAL_MS) }
      }
    ]
  };
};
