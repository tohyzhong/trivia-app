import React, { useId, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { updateSoundSettings } from "../../../redux/soundSettingsSlice";
import { RootState } from "../../../redux/store";
import { GoUnmute, GoMute } from "react-icons/go";
import { motion } from "framer-motion";

interface VolumeRowProps {
  label: string;
  value: number;
  muteTestId: string;
  onChange: (value: number) => void;
}

/** A volume slider with a mute button that brings back the level it muted. */
const VolumeRow: React.FC<VolumeRowProps> = ({
  label,
  value,
  muteTestId,
  onChange
}) => {
  const id = useId();
  const lastAudible = useRef(value || 100);
  const muted = value === 0;

  const toggleMute = () => {
    if (!muted) lastAudible.current = value;
    onChange(muted ? lastAudible.current : 0);
  };

  return (
    <div className="volume-control">
      <label htmlFor={id}>{label}</label>
      <div className="volumebar-muteicon">
        <button
          className={muted ? "muted" : "unmuted"}
          onClick={toggleMute}
          data-testid={muteTestId}
          aria-label={`${muted ? "Unmute" : "Mute"} ${label}`}
        >
          {muted ? <GoMute /> : <GoUnmute />}
        </button>
        <input
          id={id}
          type="range"
          min="0"
          max="100"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
      <span>{value}%</span>
    </div>
  );
};

const SoundSettings: React.FC = () => {
  const settings = useSelector((state: RootState) => state.soundSettings);
  const dispatch = useDispatch();
  const update = (change: Partial<typeof settings>) =>
    dispatch(updateSoundSettings({ ...settings, ...change }));

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="sound-settings">
        <h3>Game Settings</h3>

        <VolumeRow
          label="Overall Sound"
          value={settings.overallSound}
          muteTestId="overallmute"
          onChange={(overallSound) => update({ overallSound })}
        />
        <VolumeRow
          label="BGM Volume"
          value={settings.bgmVolume}
          muteTestId="bgmmute"
          onChange={(bgmVolume) => update({ bgmVolume })}
        />
        <VolumeRow
          label="SFX Volume"
          value={settings.sfxVolume}
          muteTestId="sfxmute"
          onChange={(sfxVolume) => update({ sfxVolume })}
        />

        <div className="profanity-control">
          <label style={{ fontWeight: "bold" }}>Show Profanities</label>
          <div className="profanity-toggle">
            <input
              type="checkbox"
              checked={settings.profanityEnabled}
              onChange={() =>
                update({ profanityEnabled: !settings.profanityEnabled })
              }
              id="profanity-toggle"
              data-testid="profanity-toggle"
            />
            <label htmlFor="profanity-toggle">
              {settings.profanityEnabled ? "Enabled" : "Disabled"}
            </label>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default SoundSettings;
