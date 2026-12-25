import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { useBusy } from "../../hooks/useBusy";
import { api, failureOf } from "../../utils/api";
import { playClickSound } from "../../utils/soundManager";
import ActionButton from "../ActionButton";
import CosmeticAvatar from "../cosmetics/CosmeticAvatar";
import { frameLook } from "../cosmetics/cosmeticLooks";
import { mediaQueryHook } from "../../hooks/useMediaQuery";
import { xpBonus, xpOfLevel } from "../../utils/formatXp";
import type { NextPrestige } from "./useProfile";

interface Reward {
  level: number;
  xp: number;
  xpToNext: number;
  /** All that was paid: the prestige's coins and those of the levels climbed again. */
  coins?: number;
}

interface PrestigeDialogProps {
  /** Null once the last prestige is taken and the profile has been read again. */
  offer: NextPrestige | null;
  /** What every XP point counts for before this prestige. */
  bonusNow: number;
  picture: string;
  /** The server was asked: whatever it answered, the profile is read again. */
  onAsked: () => void;
  onClose: () => void;
}

const laterText = ({ number, levelAfter }: NextPrestige) =>
  levelAfter
    ? `Next prestige: P${number + 1} at level ${levelAfter}.`
    : "This is the last prestige: from here your level climbs for ever.";

/** The frame a prestige gives, on the player's own picture. */
const NewFrame: React.FC<{
  number: number;
  picture: string;
  size: number;
}> = ({ number, picture, size }) => (
  <CosmeticAvatar
    picture={picture}
    frame={`prestige-${number}`}
    prestige={number}
    size={size}
  />
);

const frameName = (number: number) => frameLook(`prestige-${number}`)?.name;

/** What a prestige costs and gives, before anything is done. */
const Offer: React.FC<{
  offer: NextPrestige;
  bonusNow: number;
  picture: string;
}> = ({ offer, bonusNow, picture }) => (
  <>
    <div className="prestige-columns">
      <div>
        <h3>What resets</h3>
        <ul>
          <li>↺ Your level goes back to 1</li>
          <li>↺ Level prices start again from the bottom</li>
          <li>
            ↺ The XP left in your level climbs it again and pays its level coins
          </li>
        </ul>
      </div>
      <div>
        <h3>What you keep</h3>
        <ul>
          <li>✓ Coins, items and power-ups</li>
          <li>✓ Every frame, colour and title</li>
          <li>✓ The XP left in your level</li>
        </ul>
      </div>
    </div>
    <div>
      <h3>You get</h3>
      <div className="prestige-gift">
        <NewFrame number={offer.number} picture={picture} size={64} />
        <ul>
          <li>Frame: {frameName(offer.number)}</li>
          <li>A prestige star on your picture</li>
          <li>At least {offer.coins} coins</li>
        </ul>
      </div>
    </div>
    <p>{laterText(offer)}</p>
    <p>
      XP bonus: {xpBonus(bonusNow)} now, {xpBonus(offer.xpMultiplier)} after
      this prestige.
    </p>
  </>
);

const useReducedMotion = mediaQueryHook("(prefers-reduced-motion: reduce)");

/** Falls once, then leaves the page as it was; not there at all where motion is to be reduced. */
const Confetti: React.FC = () => {
  const [done, setDone] = useState(false);
  const reduced = useReducedMotion();
  if (done || reduced) return null;
  return (
    <div
      className="prestige-confetti"
      aria-hidden="true"
      onAnimationEnd={({ target, currentTarget }) => {
        // The last piece starts last, so it ends last.
        if (target === currentTarget.lastChild) setDone(true);
      }}
    >
      {Array.from({ length: 8 }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
};

/** The reward moment: what was just given and where the player stands now. */
const Taken: React.FC<{
  offer: NextPrestige;
  picture: string;
  reward: Reward;
}> = ({ offer, picture, reward }) => (
  <>
    <Confetti />
    <div className="prestige-gift">
      <NewFrame number={offer.number} picture={picture} size={96} />
      <ul>
        {/* A server not yet updated does not say what it paid. */}
        {reward.coins !== undefined && <li>+{reward.coins} coins</li>}
        <li>XP bonus {xpBonus(offer.xpMultiplier)}</li>
      </ul>
    </div>
    <p>New frame: {frameName(offer.number)}</p>
    <p>
      You are now level {reward.level} with{" "}
      {xpOfLevel(reward.xp, reward.xpToNext)} carried over. {laterText(offer)}
    </p>
  </>
);

/** Takes the prestige when asked to; a refusal is shown as the app shows any failure. */
const useTakePrestige = ({
  onAsked,
  onClose
}: Pick<PrestigeDialogProps, "onAsked" | "onClose">) => {
  const dispatch = useDispatch();
  const { busy, run } = useBusy();
  const [reward, setReward] = useState<Reward | null>(null);

  const take = () => {
    playClickSound();
    return run(async () => {
      try {
        setReward(
          await api<Reward>("/api/profile/prestige", { method: "POST" })
        );
      } catch (error) {
        dispatch(
          setError({
            errorMessage: failureOf(error, "Unable to prestige."),
            success: false
          })
        );
        // The popup lies under a modal dialog, so the dialog goes first.
        onClose();
      }
      onAsked();
    });
  };
  return { busy, reward, take };
};

/** Cancel or take before the prestige, Done after it. */
const Buttons: React.FC<{
  taken: boolean;
  busy: boolean;
  onTake: () => void;
  onClose: () => void;
}> = ({ taken, busy, onTake, onClose }) => {
  const done = useRef<HTMLDivElement>(null);

  // The button that had the focus is gone with the offer.
  useLayoutEffect(() => {
    if (taken) done.current!.querySelector("button")!.focus();
  }, [taken]);

  return (
    <div className="prestige-buttons" ref={done}>
      {taken ? (
        <ActionButton variant="primary" onClick={onClose}>
          Done
        </ActionButton>
      ) : (
        <>
          <ActionButton
            variant="plain"
            className="prestige-cancel"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </ActionButton>
          <ActionButton variant="primary" busy={busy} onClick={onTake}>
            Prestige now
          </ActionButton>
        </>
      )}
    </div>
  );
};

/** Asks before a prestige is taken, then shows what it gave. */
const PrestigeDialog: React.FC<PrestigeDialogProps> = ({
  offer: offered,
  bonusNow: bonusOffered,
  picture,
  onAsked,
  onClose
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const { busy, reward, take } = useTakePrestige({ onAsked, onClose });
  // The profile is read again behind the dialog, which must go on showing this prestige.
  const [{ offer, bonusNow }] = useState(() => ({
    offer: offered!,
    bonusNow: bonusOffered
  }));
  const { number } = offer;
  const close = () => {
    if (!busy) onClose();
  };

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // Not on the button that takes the prestige: Enter held on the opener would repeat into it.
    element.querySelector<HTMLElement>(".prestige-cancel")!.focus();
    return () => element.close();
  }, []);

  return createPortal(
    <dialog
      ref={dialog}
      className="prestige-dialog"
      aria-labelledby="prestige-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <h2 id="prestige-dialog-title">
        {reward ? `You reached Prestige ${number}` : `Prestige to P${number}?`}
      </h2>
      {reward ? (
        <Taken offer={offer} picture={picture} reward={reward} />
      ) : (
        <Offer offer={offer} bonusNow={bonusNow} picture={picture} />
      )}
      <Buttons
        taken={reward !== null}
        busy={busy}
        onTake={take}
        onClose={close}
      />
    </dialog>,
    document.body
  );
};

export default PrestigeDialog;
