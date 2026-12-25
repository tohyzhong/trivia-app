import React, { useState } from "react";
import { pictureSrc } from "../../utils/pictureSrc";

/** A stored question picture, or a notice in its place when it cannot be loaded. */
const QuestionPicture: React.FC<{
  stored: string;
  alt: string;
  style?: React.CSSProperties;
}> = ({ stored, alt, style }) => {
  // The picture that did not load: another question's picture is tried again.
  const [failed, setFailed] = useState<string | null>(null);

  return failed === stored ? (
    <p>Image unavailable</p>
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
