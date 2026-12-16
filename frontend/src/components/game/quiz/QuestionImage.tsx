import React, { useState } from "react";
import { pictureSrc } from "../../../utils/pictureSrc";

/** The picture a knowledge question asks about, or a notice when it cannot be loaded. */
const QuestionImage: React.FC<{ src: string }> = ({ src }) => {
  // The picture that did not load: another question's picture is tried again.
  const [failedImage, setFailedImage] = useState<string | null>(null);

  return (
    <div className="knowledge-question-image">
      {failedImage === src ? (
        <p>Image unavailable</p>
      ) : (
        <img
          src={pictureSrc(src)}
          alt="Question image"
          referrerPolicy="no-referrer"
          onError={() => setFailedImage(src)}
        />
      )}
    </div>
  );
};

export default QuestionImage;
