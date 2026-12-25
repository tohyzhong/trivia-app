import { createSlice, PayloadAction } from "@reduxjs/toolkit";

/** How much of the cosmetics moves on this viewer's screen. */
export const COSMETIC_EFFECTS = ["full", "calm", "off"] as const;

export type CosmeticEffects = (typeof COSMETIC_EFFECTS)[number];

/** A stored value is anyone's: whatever is not one of the three is the default. */
export const asCosmeticEffects = (value: unknown): CosmeticEffects =>
  COSMETIC_EFFECTS.find((effects) => effects === value) ?? "full";

const displaySettingsSlice = createSlice({
  name: "displaySettings",
  initialState: { cosmeticEffects: asCosmeticEffects(undefined) },
  reducers: {
    setCosmeticEffects(state, action: PayloadAction<CosmeticEffects>) {
      state.cosmeticEffects = action.payload;
    }
  }
});

export const { setCosmeticEffects } = displaySettingsSlice.actions;

export default displaySettingsSlice.reducer;
