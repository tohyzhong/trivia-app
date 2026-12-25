import React, { useId } from "react";
import { MEDALLION, type TitleLook } from "./crestLooks";
import { prismDefs } from "./shapes";

interface TitleCrestProps {
  look: TitleLook;
  /** Where the middle of the emblem lands on the 100 by 100 avatar. */
  at: [number, number];
  /** The emblem's width on that canvas. */
  width: number;
}

/** A title's emblem on the frame. */
const TitleCrest: React.FC<TitleCrestProps> = ({ look, at, width }) => {
  const prism = `${useId()}-prism`;
  const [x, y] = at;
  return (
    <g
      data-crest={look.emblem}
      transform={`translate(${x - width / 2} ${y - width / 2}) scale(${width / 24})`}
    >
      {!look.rim && <defs>{prismDefs(prism)}</defs>}
      <circle
        cx={12}
        cy={12}
        r={11.2}
        fill={MEDALLION}
        stroke={look.rim ?? `url(#${prism})`}
        strokeWidth={1.4}
      />
      {look.body}
    </g>
  );
};

export default TitleCrest;
