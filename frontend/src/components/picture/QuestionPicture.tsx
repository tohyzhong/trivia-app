import React, { useState } from "react";
import { pictureSrc } from "../../utils/pictureSrc";
import ActionButton from "../ActionButton";

/** A stored question picture, or a notice in its place when it cannot be loaded. */
const QuestionPicture: React.FC<{
  stored: string;
  alt: string;
  style?: React.CSSProperties;
  /** The label of a button that asks for a picture that did not load again; none without it. */
  retry?: string;
}> = ({ stored, alt, style, retry }) => {
  // The picture that did not load: another question's picture is tried again.
  const [failed, setFailed] = useState<string | null>(null);

  return failed === stored ? (
    <>
      <p>Image unavailable</p>
      {retry && (
        <ActionButton variant="plain" onClick={() => setFailed(null)}>
          {retry}
        </ActionButton>
      )}
    </>
  ) : (
    <img
      src={pictureSrc(stored)}
      alt={alt}
      style={style}
      referrerPolicy="no-referrer"
      onError={() => setFailed(stored)}
    />
  );
};

export default QuestionPicture;
