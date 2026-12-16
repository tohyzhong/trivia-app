/** The status of an account as shown: its words and its style class. A game ban hides the verification. */
export const statusOf = ({
  gameBan,
  verified
}: {
  gameBan: boolean;
  verified: boolean;
}) =>
  gameBan
    ? { className: "banned", label: "Banned" }
    : verified
      ? { className: "verified", label: "Verified" }
      : { className: "not-verified", label: "Not Verified" };
