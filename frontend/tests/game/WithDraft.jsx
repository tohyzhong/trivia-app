import { useSettingsDraft } from "../../src/components/game/gamelobby/useSettingsDraft";

/** Gives a component under test the settings draft its parent would hold. */
export const WithDraft = ({ settings, children }) =>
  children(useSettingsDraft(settings));
