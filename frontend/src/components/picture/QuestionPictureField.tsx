import React from "react";
import PickPictureButton from "./PickPictureButton";
import PictureCanvas from "./PictureCanvas";
import PictureError from "./PictureError";
import QuestionPicture from "./QuestionPicture";
import type { useQuestionPicture } from "./useQuestionPicture";
import "../../styles/picture.css";

const LABEL = "Meme picture (the question)";

/** Picks the picture a knowledge question asks about and shows it whole. */
const QuestionPictureField: React.FC<{
  picture: ReturnType<typeof useQuestionPicture>;
  /** The picture the question has now, shown until another is chosen. */
  current?: string;
}> = ({ picture, current }) => (
  <div className="picture-field" role="group" aria-label={LABEL}>
    <div className="picture-field-pick">
      <span>{LABEL}</span>
      <PickPictureButton label="Choose a picture" onPick={picture.choose} />
      {picture.chosen && <span>{picture.chosen.name}</span>}
      <PictureError message={picture.problem} />
    </div>
    {picture.chosen ? (
      <PictureCanvas
        picture={picture.chosen.photo}
        label="Preview of the chosen picture"
      />
    ) : (
      current && <QuestionPicture stored={current} alt="Current picture" />
    )}
  </div>
);

export default QuestionPictureField;
