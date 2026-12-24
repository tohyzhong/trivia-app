import React from "react";
import { IoClose, IoSettingsOutline } from "react-icons/io5";
import SoundSettings from "../game/subcomponents/SoundSettings";
import { playClickSound } from "../../utils/soundManager";
import { useDialogClose } from "../../hooks/useDialogClose";

const BoardSoundSettings: React.FC<{
  open: boolean;
  setOpen: (open: boolean) => void;
}> = ({ open, setOpen }) => {
  const close = () => {
    playClickSound();
    setOpen(false);
  };
  const dialogRef = useDialogClose<HTMLDivElement>(close, open);

  return (
    <>
      <button
        type="button"
        className="sound-settings-icon"
        data-testid="game-settings-icon"
        aria-label="Game settings"
        aria-expanded={open}
        onClick={() => {
          playClickSound();
          setOpen(true);
        }}
      >
        <IoSettingsOutline aria-hidden="true" />
      </button>
      <p className="hover-text-2 sound-settings-icon-text">Game Settings</p>

      {open && (
        <div
          ref={dialogRef}
          className="sound-settings-popup"
          role="dialog"
          aria-modal="true"
          aria-label="Game settings"
          tabIndex={-1}
        >
          <button
            type="button"
            className="submode-select-close"
            aria-label="Close game settings"
            onClick={close}
          >
            <IoClose aria-hidden="true" />
          </button>
          <SoundSettings />
        </div>
      )}
    </>
  );
};

export default BoardSoundSettings;
