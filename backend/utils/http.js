/**
 * Answers 500 without the thrown error, which goes to the log instead of the client. `message` is
 * an optional line the page can show.
 */
export function serverError(res, err, message) {
  console.error(err);
  return res
    .status(500)
    .json(
      message ? { message, error: "Server error" } : { error: "Server error" }
    );
}
