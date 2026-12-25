import { describe, expect, it } from "vitest";
import { rulesetsFor } from "../../src/components/game/gamelobby/gameRules.ts";
import { RULESETS, rulesetFits } from "../../../backend/game/rulesets.js";

const TYPES = ["solo", "coop", "versus"].flatMap((mode) =>
  ["classic", "knowledge"].map((format) => `${mode}-${format}`)
);

describe("the scoring a lobby type offers", () => {
  it.each(
    TYPES.flatMap((lobbyType) =>
      [false, true].map((teams) => [lobbyType, teams])
    )
  )(
    "offers %s with teams %s exactly what the server accepts",
    (lobbyType, teams) => {
      const offered = rulesetsFor(lobbyType, teams).map(({ value }) => value);
      const accepted = RULESETS.filter((ruleset) =>
        rulesetFits(lobbyType, { ruleset, teams })
      );

      expect(offered).toEqual(accepted);
    }
  );

  it("leaves Quick Draw out of co-op and Last Meme Standing out of teams", () => {
    const values = (lobbyType, teams) =>
      rulesetsFor(lobbyType, teams).map(({ value }) => value);

    expect(values("coop-classic", false)).not.toContain("quickdraw");
    expect(values("coop-knowledge", false)).not.toContain("quickdraw");
    expect(values("versus-classic", false)).toContain("lives");
    expect(values("versus-classic", true)).not.toContain("lives");
  });
});
