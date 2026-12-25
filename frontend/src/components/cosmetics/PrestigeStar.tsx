import React, { useId } from "react";
import { PRESTIGE_COLOURS, TOP_PRESTIGE, TOP_PRESTIGE_RIM } from "./prestige";
import { GOLD, metalDefs, point, starPoints } from "./shapes";

interface PrestigeStarProps {
  /** 1 to 10. */
  prestige: number;
  /** Whole hundreds of levels of the endless run after the tenth prestige. */
  hundreds: number;
  /** The avatar's width and height in px. */
  size: number;
}

// Where the pips sit, in degrees clockwise from the right, by their number.
const PIP_ANGLES = [[], [90], [160, 20], [160, 90, 20], [170, 125, 55, 10]];
const PIPS_IN_A_RING = 5;
// Where the pips sit without the crown: at the sides, off the picture and above the star's foot.
const SIDE_PIP_ANGLES = [
  [],
  [20],
  [160, 20],
  [160, 20, 340],
  [200, 160, 20, 340]
];
// Where the open ring ends, in degrees below the horizontal: no lower than the star.
const RING_END = 37;
const RING_FROM = point(32, 34, 24.5, 180 - RING_END);
const RING_TO = point(32, 34, 24.5, RING_END);
const OPEN_RING = `M${RING_FROM.join(" ")}A24.5 24.5 0 1 1 ${RING_TO.join(" ")}`;
// Less shadow than a frame's metal: the ring and crown stay 3 to 1 on #444444.
const GOLD_SHADE = 0.3;

/** The gilded ring of five pips; open at the bottom where the lists leave no room below. */
const gildedRing = (paint: string, open: boolean) => {
  const drawn = {
    "data-ring": "",
    fill: "none",
    stroke: paint,
    strokeWidth: 3
  };
  return open ? (
    <path d={OPEN_RING} {...drawn} />
  ) : (
    <circle cx={32} cy={34} r={24.5} {...drawn} />
  );
};

/** A rim is a wider outline on a smaller star, so that it reaches no further than the others. */
const outlinedStar = (cx: number, cy: number, fill: string, rim?: string) => (
  <polygon
    points={starPoints(5, rim ? 18 : 19, rim ? 11 : 11.5, cx, cy)}
    fill={fill}
    stroke={rim ?? "#000"}
    strokeWidth={rim ? 3.2 : 1.6}
    strokeLinejoin="round"
  />
);

/**
 * The star of the tenth prestige: a pip per 100 endless levels, five to a ring. Under the crown
 * from FULL_FROM; below that every prestige is this star, without it.
 */
const Medal: React.FC<{
  hundreds: number;
  fill: string;
  small: boolean;
  rim?: string;
}> = ({ hundreds, fill, small, rim }) => {
  const gold = `${useId()}-gold`;
  const ringed = hundreds >= PIPS_IN_A_RING;
  return (
    <svg viewBox="0 0 64 64">
      <defs>{metalDefs(gold, GOLD, GOLD_SHADE)}</defs>
      {ringed && gildedRing(`url(#${gold})`, small)}
      {(small ? SIDE_PIP_ANGLES : PIP_ANGLES)[hundreds % PIPS_IN_A_RING].map(
        (angle) => {
          const [x, y] = point(32, 34, ringed ? 29.5 : 26, angle);
          return (
            <circle
              key={angle}
              data-pip=""
              cx={x}
              cy={y}
              r={3.4}
              fill="#fde68a"
              stroke="#000"
            />
          );
        }
      )}
      {outlinedStar(32, 34, fill, rim)}
      {!small && (
        <path
          data-crown=""
          d="M21 14L19 4L26 9L32 1L38 9L45 4L43 14Z"
          fill={`url(#${gold})`}
          stroke="#000"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};

// Below STAR_FROM the star is a pill reading "P3"; below FULL_FROM it is the small star of the
// lists; from LARGE_FROM it is the large one and counts its rings.
const STAR_FROM = 40;
const FULL_FROM = 64;
const LARGE_FROM = 96;

const starClass = (size: number, crowned: boolean) => {
  if (size < FULL_FROM) return "cosmetic-star cosmetic-star--small";
  return `cosmetic-star${size < LARGE_FROM ? "" : " cosmetic-star--large"}${crowned ? " cosmetic-star--crowned" : ""}`;
};

/** The numbered medallion at the bottom of the avatar. */
const PrestigeStar: React.FC<PrestigeStarProps> = ({
  prestige,
  hundreds,
  size
}) => {
  const colour = PRESTIGE_COLOURS[prestige - 1];
  if (size < STAR_FROM)
    return (
      <span
        className="cosmetic-pill"
        data-star="pill"
        style={{ backgroundColor: colour }}
        aria-hidden="true"
      >
        <b data-number="">P{prestige}</b>
      </span>
    );
  const top = prestige === TOP_PRESTIGE;
  const small = size < FULL_FROM;
  const endless = top ? hundreds : 0;
  const rings = Math.floor(endless / PIPS_IN_A_RING);
  return (
    <span className={starClass(size, top)} data-star="star" aria-hidden="true">
      {small || top ? (
        <Medal
          hundreds={endless}
          fill={colour}
          small={small}
          rim={small && top ? TOP_PRESTIGE_RIM : undefined}
        />
      ) : (
        <svg viewBox="0 0 40 40">{outlinedStar(20, 20, colour)}</svg>
      )}
      <b
        className="cosmetic-star-number"
        data-number=""
        style={small ? undefined : { backgroundColor: colour }}
      >
        {prestige}
      </b>
      {size >= LARGE_FROM && rings > 0 && (
        <b className="cosmetic-star-count" data-count="">
          {rings}
        </b>
      )}
    </span>
  );
};

export default PrestigeStar;
