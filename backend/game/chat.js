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
