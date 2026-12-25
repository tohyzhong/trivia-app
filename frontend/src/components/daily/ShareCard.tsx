import React, { useState } from "react";
import ActionButton from "../ActionButton";
import { useBusy } from "../../hooks/useBusy";

/** Shares through the browser's share sheet, else the clipboard, and says what happened. */
const send = async (text: string) => {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return "Shared.";
    } catch (error) {
      // The player closed the sheet: copying instead would not be what they asked for.
      if ((error as Error).name === "AbortError") return "Not shared.";
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return "Copied.";
  } catch {
    return "Could not copy. Select the text above and copy it.";
  }
};

/** The server's text about a finished puzzle, as it is: it never names the answer. */
const ShareCard: React.FC<{ text: string }> = ({ text }) => {
  const [said, setSaid] = useState("");
  const { busy, run } = useBusy();
  const share = () =>
    run(async () => {
      setSaid("");
      setSaid(await send(text));
    });

  return (
    <div className="daily-share">
      <p className="daily-card daily-share-text" data-testid="share-text">
        {text}
      </p>
      <ActionButton variant="success" busy={busy} onClick={share}>
        Share
      </ActionButton>
      <p className="daily-share-said" role="status">
        {said}
      </p>
    </div>
  );
};

export default ShareCard;
