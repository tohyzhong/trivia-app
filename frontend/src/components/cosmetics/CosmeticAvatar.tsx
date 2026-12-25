import React, { useId } from "react";
import "../../styles/cosmetics.css";
import { pictureProps } from "../../utils/pictureSrc";
import { frameLook, titleLook, type FrameLook } from "./cosmeticLooks";
import { metalDefs, type Paint } from "./shapes";
import { TOP_PRESTIGE } from "./prestige";
import type { TitleLook } from "./crestLooks";
import PrestigeStar from "./PrestigeStar";
import TitleCrest from "./TitleCrest";

interface CosmeticAvatarProps {
  picture?: string;
  frame?: string;
  title?: string;
  /** 1 to 10; anything else is no prestige. */
  prestige?: number;
  /** Levels reached in the endless run after the tenth prestige. */
  masterLevels?: number;
  /** The width and height in px. */
  size: number;
}

const haloDefs = (id: string, [inner, outer]: [string, string]) => (
  <radialGradient id={id}>
    <stop offset={0.6} stopColor={inner} stopOpacity={0} />
    <stop offset={0.76} stopColor={inner} stopOpacity={0.55} />
    <stop offset={0.9} stopColor={outer} stopOpacity={0.3} />
    <stop offset={1} stopColor={outer} stopOpacity={0} />
  </radialGradient>
);

/** A light that sweeps across the metal of the ring, and only across it. */
const shineSweep = (look: FrameLook, id: (name: string) => string) => (
  <>
    <mask
      id={id("mask")}
      maskUnits="userSpaceOnUse"
      x={0}
      y={0}
      width={100}
      height={100}
    >
      {look.ring(() => "#fff")}
    </mask>
    <linearGradient id={id("sheen")}>
      <stop offset={0} stopColor="#fff" stopOpacity={0} />
      <stop offset={0.5} stopColor="#fff" stopOpacity={0.8} />
      <stop offset={1} stopColor="#fff" stopOpacity={0} />
    </linearGradient>
    <g mask={`url(#${id("mask")})`}>
      <polygon
        className="cosmetic-fx-shine"
        points="30,0 44,0 14,100 0,100"
        fill={`url(#${id("sheen")})`}
      />
    </g>
  </>
);

const Art: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg className="cosmetic-art" viewBox="0 0 100 100" aria-hidden="true">
    {children}
  </svg>
);

/** The frame's layers behind the picture, or the plain disc of a player without one. */
const Behind: React.FC<{
  look?: FrameLook;
  id: (name: string) => string;
  paint: Paint;
  compact: boolean;
}> = ({ look, id, paint, compact }) => {
  if (!look)
    return (
      <Art>
        <circle className="cosmetic-plain" cx={50} cy={50} r={36} />
      </Art>
    );
  return (
    <Art>
      <defs>
        {metalDefs(id("metal"), look.metal, look.shade)}
        {look.halo && haloDefs(id("halo"), look.halo)}
        {look.defs?.(id)}
      </defs>
      <g data-motif={look.motif}>
        {!compact && look.fineBack?.(paint)}
        {look.back?.(paint)}
        {look.base}
        {look.ring(paint)}
      </g>
      {look.shine && shineSweep(look, id)}
    </Art>
  );
};

/** The picture between the back and the front of what is worn. */
const Framed: React.FC<{
  look?: FrameLook;
  picture?: string;
  /** Without room for the motifs and the crest. */
  compact: boolean;
  crest?: React.ReactNode;
}> = ({ look, picture, compact, crest }) => {
  // Each avatar owns its gradients: a list shows many, and ids must not repeat.
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const paint: Paint = (name) => `url(#${id(name)})`;
  return (
    <>
      <Behind look={look} id={id} paint={paint} compact={compact} />
      <img
        className={`cosmetic-picture${look ? "" : " cosmetic-picture--plain"}`}
        {...pictureProps(picture)}
        alt=""
      />
      <Art>
        {look?.front?.(paint)}
        {!compact && look?.fine?.(paint)}
        {!compact && crest}
      </Art>
    </>
  );
};

// The smallest avatar with room for the crest and the fine motifs.
const ROOMY = 48;

const isPrestige = (value = 0) =>
  Number.isInteger(value) && value >= 1 && value <= TOP_PRESTIGE;

const hundredsOf = (levels = 0) =>
  Number.isFinite(levels) && levels > 0 ? Math.floor(levels / 100) : 0;

const prestigeText = (prestige: number, hundreds: number) =>
  prestige === TOP_PRESTIGE && hundreds > 0
    ? `prestige ${prestige} with ${hundreds * 100} Rizz Master levels`
    : `prestige ${prestige}`;

/**
 * What the avatar wears, as the picture's role and name. A plain one gets neither: the player's
 * name beside it says enough.
 */
const described = (look?: FrameLook, titled?: TitleLook, stars?: string) =>
  look || titled || stars
    ? {
        role: "img",
        "aria-label": [
          look ? `${look.name} frame` : "no frame",
          titled && `${titled.name} title`,
          stars
        ]
          .filter(Boolean)
          .join(", ")
      }
    : {};

/** A player's picture with what they wear, drawn by code. */
const CosmeticAvatar: React.FC<CosmeticAvatarProps> = ({
  picture,
  frame,
  title,
  prestige,
  masterLevels,
  size
}) => {
  if (!Number.isFinite(size) || size <= 0) return null;
  const look = frameLook(frame);
  const titled = titleLook(title);
  const starred = isPrestige(prestige);
  const hundreds = hundredsOf(masterLevels);
  return (
    <span
      className="cosmetic-avatar"
      style={{ width: size, height: size }}
      {...described(
        look,
        titled,
        starred ? prestigeText(prestige, hundreds) : undefined
      )}
    >
      <Framed
        look={look}
        picture={picture}
        compact={size < ROOMY}
        crest={
          titled && (
            <TitleCrest
              look={titled}
              at={look?.crest ? [80, 20] : [50, 10]}
              width={size >= 96 ? 26 : 30}
            />
          )
        }
      />
      {starred && (
        <PrestigeStar prestige={prestige} hundreds={hundreds} size={size} />
      )}
    </span>
  );
};

export default CosmeticAvatar;
