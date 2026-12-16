import React from "react";
import { IoClose, IoSettingsOutline } from "react-icons/io5";
import SoundSettings from "../game/subcomponents/SoundSettings";
import { playClickSound } from "../../utils/soundManager";

const BoardSoundSettings: React.FC<{
  open: boolean;
  setOpen: (open: boolean) => void;
}> = ({ open, setOpen }) => (
  <>
    <IoSettingsOutline
      onClick={() => {
        playClickSound();
        setOpen(true);
      }}
      className="sound-settings-icon"
      data-testid="game-settings-icon"
    />
    <p className="hover-text-2 sound-settings-icon-text">Game Settings</p>

    {open && (
      <div className="sound-settings-popup">
        <IoClose
          className="submode-select-close"
          onClick={() => {
            playClickSound();
            setOpen(false);
          }}
        />
        <SoundSettings />
      </div>
    )}
  </>
);

export default BoardSoundSettings;
