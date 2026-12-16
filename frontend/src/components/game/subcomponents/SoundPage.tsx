import React, { useEffect, useRef, useState } from "react";
import type { IconType } from "react-icons";
import { IoClose, IoSettingsOutline } from "react-icons/io5";
import { playClickSound } from "../../../utils/soundManager";
import SoundSettings from "./SoundSettings";

interface SoundPageProps {
  // The class of the "Game Settings" caption under the gear: the main page styles it differently.
  hoverClass?: string;
  // For a page that dims or disables its own controls while the popup is open.
  onOpenChange?: (open: boolean) => void;
}

interface IconButtonProps {
  icon: IconType;
  label: string;
  onPress: (icon: Element) => void;
  className: string;
  "data-testid"?: string;
}

// An icon that works as a button for the mouse, the keyboard and a screen reader.
const IconButton: React.FC<IconButtonProps> = ({
  icon: Icon,
  label,
  onPress,
  ...rest
}) => (
  <Icon
    {...rest}
    role="button"
    tabIndex={0}
    aria-label={label}
    onClick={(event: React.MouseEvent) => onPress(event.currentTarget)}
    onKeyDown={(event: React.KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onPress(event.currentTarget);
      }
    }}
  />
);

/** The gear that opens the one sound popup every game screen shares. */
const SoundPage: React.FC<SoundPageProps> = ({
  hoverClass = "hover-text-2",
  onOpenChange
}) => {
  const [open, setOpen] = useState(false);
  const opener = useRef<Element | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const toggle = (next: boolean) => {
    playClickSound();
    setOpen(next);
    onOpenChange?.(next);
    if (!next) (opener.current as HTMLElement | null)?.focus();
  };

  // Focus goes into the popup when it opens, and back to the gear when it closes.
  useEffect(() => {
    if (open) dialog.current?.focus();
  }, [open]);

  return (
    <>
      <IconButton
        icon={IoSettingsOutline}
        label="Game settings"
        onPress={(icon) => {
          opener.current = icon;
          toggle(true);
        }}
        className="sound-settings-icon"
        data-testid="game-settings"
      />
      <p className={`${hoverClass} sound-settings-icon-text`}>Game Settings</p>

      {open && (
        <div
          ref={dialog}
          className="sound-settings-popup"
          role="dialog"
          aria-label="Game settings"
          tabIndex={-1}
          onKeyDown={(event) => event.key === "Escape" && toggle(false)}
        >
          <IconButton
            icon={IoClose}
            label="Close game settings"
            onPress={() => toggle(false)}
            className="submode-select-close"
          />
          <SoundSettings />
        </div>
      )}
    </>
  );
};

export default SoundPage;
