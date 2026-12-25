import React, { useRef } from "react";
import { PICTURE_TYPES } from "../../utils/picture";
import ActionButton from "../ActionButton";

/** A button that opens the device's file chooser for one picture. */
const PickPictureButton: React.FC<{
  label: string;
  onPick: (file: File) => void;
}> = ({ label, onPick }) => {
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <ActionButton variant="primary" onClick={() => input.current?.click()}>
        {label}
      </ActionButton>
      <input
        ref={input}
        type="file"
        hidden
        accept={PICTURE_TYPES}
        aria-label={`${label} file`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Emptied, so the same file can be chosen again.
          event.target.value = "";
          if (file) onPick(file);
        }}
      />
    </>
  );
};

export default PickPictureButton;
