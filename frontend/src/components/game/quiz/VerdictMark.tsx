import React from "react";

/** Says right or wrong by shape and name, beside the colour. */
const VerdictMark: React.FC<{ correct: boolean }> = ({ correct }) => (
  <span
    className="verdict-mark"
    role="img"
    aria-label={correct ? "Correct" : "Wrong"}
  >
    {correct ? "✓" : "✗"}
  </span>
);

export default VerdictMark;
