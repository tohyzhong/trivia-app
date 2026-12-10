export const MAX_CHAT_MESSAGES = 100;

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
