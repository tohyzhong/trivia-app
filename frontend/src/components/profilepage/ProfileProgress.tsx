import React, { useState } from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { playClickSound } from "../../utils/soundManager";
import ActionButton from "../ActionButton";
import PlayerLook from "../cosmetics/PlayerLook";
import XpBar from "../XpBar";
import PrestigeDialog from "./PrestigeDialog";
import { xpBonus } from "../../utils/formatXp";
import type { NextPrestige, UserProfile } from "./useProfile";
import "../../styles/profile-progress.css";

interface ProfileProgressProps {
  user: UserProfile;
  /** Only the account itself is offered its next prestige. */
  own: boolean;
  refresh: () => void;
}

/** The button once the level of the next prestige is reached, else how far it is. */
const WayToPrestige: React.FC<{
  level: number;
  next: NextPrestige;
  onAsk: () => void;
}> = ({ level, next: { number, level: needed }, onAsk }) => {
  const left = needed - level;
  if (left > 0)
    return (
      <p>
        Next prestige at level {needed}, {left}{" "}
        {left === 1 ? "level" : "levels"} to go.
      </p>
    );
  return (
    <div className="progress-ready">
      <p>
        Level {needed} reached: Prestige {number} is ready.
      </p>
      <ActionButton variant="primary" onClick={onAsk}>
        Prestige to P{number}
      </ActionButton>
    </div>
  );
};

/** The way to the next prestige and the dialog that takes it. */
const Prestiging: React.FC<Pick<ProfileProgressProps, "user" | "refresh">> = ({
  user: { level, xpMultiplier, nextPrestige, profilePicture },
  refresh
}) => {
  const [asking, setAsking] = useState(false);
  return (
    <>
      {nextPrestige && (
        <WayToPrestige
          level={level}
          next={nextPrestige}
          onAsk={() => {
            playClickSound();
            setAsking(true);
          }}
        />
      )}
      {/* Apart from the way: after the reward there may be no further one to show. */}
      {asking && (
        <PrestigeDialog
          offer={nextPrestige}
          bonusNow={xpMultiplier}
          picture={profilePicture}
          onAsked={refresh}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
};

/** The head of a profile: the picture with its prestige star, the name, level and XP. */
const ProfileProgress: React.FC<ProfileProgressProps> = ({
  user,
  own,
  refresh
}) => {
  const phone = useIsPhone();
  const { username, level, xp, xpToNext, prestige, profilePicture } = user;
  const { xpMultiplier } = user;
  return (
    <section className="progress-card" aria-label="Progress">
      <PlayerLook
        name={username}
        badge={user}
        picture={profilePicture}
        size={phone ? 80 : 128}
        large
      />
      <div className="progress-body">
        {/* The name is read beside the picture; the heading is for a screen reader. */}
        <h1 className="profile-name">{username}&apos;s Profile</h1>
        <XpBar level={level} xp={xp} xpToNext={xpToNext} />
        {/* A server not yet updated sends no multiplier: nothing is said rather than a guess. */}
        {prestige > 0 && xpMultiplier !== undefined && (
          <p>
            XP bonus {xpBonus(xpMultiplier)} (Prestige {prestige}).
          </p>
        )}
        {own && <Prestiging user={user} refresh={refresh} />}
      </div>
    </section>
  );
};

export default ProfileProgress;
