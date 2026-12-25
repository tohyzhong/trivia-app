import React, { useId, type ComponentProps, type CSSProperties } from "react";
import "../../styles/cosmetics.css";
import { auraLook } from "./cosmeticLooks";
import type { AuraLook } from "./auraLooks";
import CosmeticAvatar from "./CosmeticAvatar";
import type { Paint } from "./shapes";

interface AuraProps {
  aura?: string;
  name: string;
  /** The avatar the shapes rise around; without one only the name carries the aura. */
  avatar?: ComponentProps<typeof CosmeticAvatar>;
  /** The size of a profile header. */
  large?: boolean;
  /** What stands under the name, such as the title plate. */
  children?: React.ReactNode;
}

/** The energy shapes, behind everything else in the list or card around them. */
const Field: React.FC<{ look: AuraLook; size?: number }> = ({ look, size }) => {
  // Each aura owns its gradients: a list shows many, and ids must not repeat.
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const paint: Paint = (name) => `url(#${id(name)})`;
  return (
    <span className="cosmetic-aura-field" aria-hidden="true">
      {look.defs && (
        <svg width={0} height={0}>
          <defs>{look.defs(id)}</defs>
        </svg>
      )}
      {look.ribbons?.map(({ band, clip, effect }) => (
        <span
          key={band}
          data-ribbon
          className={`cosmetic-fx-${effect} cosmetic-ribbon cosmetic-ribbon--${band}`}
          style={{ clipPath: clip }}
        />
      ))}
      {size > 0 && look.around && (
        // The canvas is wider than the avatar, so the shapes reach beyond its box.
        <svg
          data-around
          className="cosmetic-aura-around"
          viewBox="27.3 27.3 45.4 45.4"
          style={{ width: size, height: size }}
        >
          {look.around(paint)}
        </svg>
      )}
      {look.along && (
        <svg
          data-along
          className="cosmetic-aura-along"
          viewBox="0 0 200 40"
          preserveAspectRatio="none"
        >
          {look.along(paint)}
        </svg>
      )}
    </span>
  );
};

/** The name in its aura's colours, on a dark backing no wider than the name. */
const Name: React.FC<{ look?: AuraLook; name: string }> = ({ look, name }) => {
  if (!look)
    return (
      <span className="cosmetic-plain-name" dir="auto">
        {name}
      </span>
    );
  return (
    <span
      className="cosmetic-aura-name"
      dir="auto"
      style={
        {
          "--cosmetic-backing": look.backing,
          "--cosmetic-name-gradient": `linear-gradient(90deg,${look.stops.join(",")})`,
          color: look.stops[0]
        } as CSSProperties
      }
    >
      <span className="cosmetic-aura-backing" aria-hidden="true" />
      <span
        className={`cosmetic-aura-letters${look.nameEffect ? ` cosmetic-fx-${look.nameEffect}` : ""}`}
      >
        {name}
      </span>
      {look.ornament}
    </span>
  );
};

/** A player's name with their aura. */
const Aura: React.FC<AuraProps> = ({ aura, name, avatar, large, children }) => {
  // Without a name there is nothing to colour, and a backing alone would be a dark blot.
  const look = name ? auraLook(aura) : undefined;
  return (
    <span className={`cosmetic-aura${large ? " cosmetic-aura--large" : ""}`}>
      {look && <Field look={look} size={avatar?.size} />}
      {avatar && <CosmeticAvatar {...avatar} />}
      <span className="cosmetic-aura-text">
        <Name look={look} name={name} />
        {children}
      </span>
    </span>
  );
};

export default Aura;
