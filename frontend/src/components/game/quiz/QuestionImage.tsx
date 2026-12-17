import React from "react";
import QuestionPicture from "../../picture/QuestionPicture";

/** The picture a knowledge question asks about. */
const QuestionImage: React.FC<{ src: string }> = ({ src }) => (
  <div className="knowledge-question-image">
    <QuestionPicture stored={src} alt="Question image" />
  </div>
);

export default QuestionImage;
