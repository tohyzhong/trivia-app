import React, { useId } from "react";
import PictureError from "./PictureError";
import type { useRightsClaim } from "./useRightsClaim";
import "../../styles/picture.css";

/** The uploader's claim of the right to use a picture, each problem under its own field. */
const RightsFields: React.FC<{
  rights: ReturnType<typeof useRightsClaim>;
}> = ({ rights }) => {
  const id = useId();
  const { confirmed, source } = rights.problems;
  const confirmId = `${id}-confirm`;
  const sourceId = `${id}-source`;
  const noteId = `${id}-note`;

  return (
    <div className="rights-fields">
      <label className="rights-confirm">
        <input
          type="checkbox"
          checked={rights.confirmed}
          onChange={(e) => rights.setConfirmed(e.target.checked)}
          aria-invalid={Boolean(confirmed)}
          aria-describedby={confirmed ? confirmId : undefined}
        />
        This is my own picture or I have the right to use it
      </label>
      <PictureError id={confirmId} message={confirmed} />

      <label htmlFor={sourceId}>Source link</label>
      <input
        id={sourceId}
        type="text"
        inputMode="url"
        autoComplete="off"
        placeholder="https://example.com/where-i-found-it"
        value={rights.source}
        onChange={(e) => rights.setSource(e.target.value)}
        aria-invalid={Boolean(source)}
        aria-describedby={noteId}
      />
      {source ? (
        <PictureError id={noteId} message={source} />
      ) : (
        <p id={noteId} className="rights-hint">
          Where the picture comes from, for example the page you found it on (up
          to 300 characters).
        </p>
      )}
    </div>
  );
};

export default RightsFields;
