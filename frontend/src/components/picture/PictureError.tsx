import React from "react";
import "../../styles/picture.css";

/** Why a picture was not taken, with a sign so that colour is not the only cue. */
const PictureError: React.FC<{ message: string | null }> = ({ message }) =>
  message ? (
    <p className="picture-error" role="alert">
      <span aria-hidden="true">⚠</span>
      <span>{message}</span>
    </p>
  ) : null;

export default PictureError;
