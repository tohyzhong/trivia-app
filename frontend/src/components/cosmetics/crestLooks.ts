// The emblem of each title, drawn on a 24 by 24 medallion.
import { createElement as el, Fragment, type ReactNode } from "react";
import { each, starPoints } from "./shapes";

export interface TitleLook {
  name: string;
  /** What the emblem shows. */
  emblem: string;
  /** The material of the title's plate, by name. */
  plate: string;
  /** The rim of the medallion; absent for the rainbow rim. */
  rim?: string;
  body: ReactNode;
}

export const MEDALLION = "#14181d";

const horns = [
  el("path", {
    d: "M7.6 10Q7.6 7 12 7Q16.4 7 16.4 10V14.2Q16.4 17.6 12 17.6Q7.6 17.6 7.6 14.2Z",
    fill: "#3b3350",
    stroke: "#a78bfa",
    strokeWidth: 0.7
  }),
  el("path", {
    d: "M7.9 9.4Q5 8 5.3 4.8Q8.6 6 9.6 8.4Z M16.1 9.4Q19 8 18.7 4.8Q15.4 6 14.4 8.4Z",
    fill: "#d1d5db"
  }),
  el("circle", { cx: 10, cy: 12.3, r: 1.3, fill: "#f87171" }),
  el("circle", { cx: 14, cy: 12.3, r: 1.3, fill: "#f87171" })
];

export const BOUGHT_AND_LEVEL_TITLES: Record<string, TitleLook> = {
  npc: {
    name: "NPC",
    emblem: "speech-bubble",
    plate: "npc",
    rim: "#9aa4af",
    body: el(
      Fragment,
      null,
      el("path", {
        d: "M5 7.5Q5 5.5 7 5.5H17Q19 5.5 19 7.5V13Q19 15 17 15H11L7.5 18.5V15H7Q5 15 5 13Z",
        fill: "#e5e7eb"
      }),
      each([9, 12, 15], (cx) =>
        el("circle", { cx, cy: 10.3, r: 1.1, fill: MEDALLION })
      )
    )
  },
  "lowkey-genius": {
    name: "Lowkey Genius",
    emblem: "light-bulb",
    plate: "genius",
    rim: "#5eead4",
    body: el(
      Fragment,
      null,
      el("path", {
        d: "M12 4.5A5 5 0 0 1 14.6 13.8V15.5H9.4V13.8A5 5 0 0 1 12 4.5Z",
        fill: "#fde68a"
      }),
      el("rect", {
        x: 9.6,
        y: 16.4,
        width: 4.8,
        height: 1.4,
        rx: 0.7,
        fill: "#5eead4"
      }),
      el("rect", {
        x: 10.4,
        y: 18.4,
        width: 3.2,
        height: 1.2,
        rx: 0.6,
        fill: "#5eead4"
      })
    )
  },
  "main-character": {
    name: "Main Character",
    emblem: "star",
    plate: "main",
    rim: "#fcd34d",
    body: el("polygon", {
      points: starPoints(5, 8, 3.4, 12, 12.5),
      fill: "#fcd34d"
    })
  },
  "final-boss": {
    name: "Final Boss",
    emblem: "horns",
    plate: "boss",
    body: el(Fragment, null, ...horns)
  },
  "level-5": {
    name: "Fresh Spawn",
    emblem: "sprout",
    plate: "spawn",
    rim: "#4ade80",
    body: el(
      Fragment,
      null,
      el("path", {
        d: "M12 19V12",
        stroke: "#4ade80",
        strokeWidth: 1.8,
        fill: "none",
        strokeLinecap: "round"
      }),
      el("path", {
        d: "M12 12Q12 7 6.5 6.5Q6.5 12 12 12Z M12 13.5Q12 8.5 17.5 8Q17.5 13.5 12 13.5Z",
        fill: "#4ade80"
      })
    )
  },
  "level-30": {
    name: "Grind Mode",
    emblem: "gear",
    plate: "grind",
    rim: "#94a3b8",
    body: el(
      Fragment,
      null,
      el("polygon", {
        points: starPoints(8, 8.6, 6.4, 12, 12),
        fill: "#cbd5e1"
      }),
      el("circle", { cx: 12, cy: 12, r: 2.8, fill: MEDALLION })
    )
  }
};

/** The crown every endless-run title carries. */
export const crownTitle = (levels: string): TitleLook => ({
  name: `Rizz Master ${levels}`,
  emblem: "crown",
  plate: "rizz-master",
  rim: "#fde68a",
  body: el(
    Fragment,
    null,
    el("path", {
      d: "M5.5 16.5L5 8.5L9 11.5L12 6.5L15 11.5L19 8.5L18.5 16.5Z",
      fill: "#fcd34d"
    }),
    el("rect", {
      x: 5.5,
      y: 17.4,
      width: 13,
      height: 1.6,
      rx: 0.6,
      fill: "#fde68a"
    })
  )
});
