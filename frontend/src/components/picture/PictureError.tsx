import React from "react";
import "../../styles/picture.css";

/** Why a picture was not taken, with a sign so that colour is not the only cue. */
const PictureError: React.FC<{ message?: string | null; id?: string }> = ({
  message,
  id
}) =>
  message ? (
    <p className="picture-error" role="alert" id={id}>
      <span aria-hidden="true">⚠</span>
      {message}
    </p>
  ) : null;

export default PictureError;
