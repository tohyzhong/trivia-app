/** The message a failed API call carries: a message, an error, or the messages of a schema refusal. */
export const messageOf = (
  result: { message?: string; error?: string; errors?: { msg: string }[] },
  fallback: string
) =>
  result.message ||
  result.error ||
  result.errors?.map((error) => error.msg).join("\n") ||
  fallback;
