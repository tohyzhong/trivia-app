import React from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  setCosmeticEffects,
  type CosmeticEffects
} from "../../redux/displaySettingsSlice";
import type { RootState } from "../../redux/store";
import { mediaQueryHook } from "../../hooks/useMediaQuery";
import "../../styles/cosmetics.css";

const CHOICES: [CosmeticEffects, string, string][] = [
  ["full", "Full", "Everything moves, as designed."],
  [
    "calm",
    "Calm",
    "Only smooth, continuous motion. No flicker, flashes or sweeps."
  ],
  ["off", "Off", "Nothing moves."]
];

const useReducedMotion = mediaQueryHook("(prefers-reduced-motion: reduce)");

/** How much of everyone's cosmetics moves on this viewer's screen. */
const CosmeticEffectsSection: React.FC = () => {
  const chosen = useSelector(
    (state: RootState) => state.displaySettings.cosmeticEffects
  );
  const dispatch = useDispatch();
  // The stylesheet stops everything then, whatever is chosen: say so, or the choice misleads.
  const reduced = useReducedMotion();
  return (
    <section className="cosmetic-effects">
      <h2 id="cosmetic-effects-title">Cosmetic effects</h2>
      <p id="cosmetic-effects-about">
        How avatars, frames and names move on your screen. Saved on this device.
      </p>
      {reduced && (
        <p id="cosmetic-effects-reduced" className="cosmetic-effects-note">
          Your device asks for reduced motion, so effects are off on this device
          whatever you choose here.
        </p>
      )}
      <div
        role="radiogroup"
        className="cosmetic-effects-choices"
        aria-labelledby="cosmetic-effects-title"
        aria-describedby={`cosmetic-effects-about${reduced ? " cosmetic-effects-reduced" : ""}`}
      >
        {CHOICES.map(([value, label, help]) => (
          <label key={value} className="cosmetic-effects-choice">
            <input
              type="radio"
              name="cosmetic-effects"
              value={value}
              checked={chosen === value}
              onChange={() => dispatch(setCosmeticEffects(value))}
              aria-labelledby={`cosmetic-effects-${value}`}
              aria-describedby={`cosmetic-effects-${value}-help`}
            />
            <span>
              <b id={`cosmetic-effects-${value}`}>{label}</b>
              <span id={`cosmetic-effects-${value}-help`}>{help}</span>
            </span>
          </label>
        ))}
      </div>
    </section>
  );
};

export default CosmeticEffectsSection;
