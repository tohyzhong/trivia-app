import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import { useIsGuest } from "../../../hooks/useIsGuest";
import type { GameSetting } from "../../../types/lobby";

const NUMBER_FIELDS = ["difficulty", "numQuestions", "timePerQuestion"];

type Input = Pick<HTMLInputElement, "name" | "value" | "checked" | "type">;

const withInput = (
  settings: GameSetting,
  { name, value, checked, type }: Input
): GameSetting => {
  if (name === "categories") {
    return {
      ...settings,
      categories: checked
        ? [...settings.categories, value]
        : settings.categories.filter((category) => category !== value)
    };
  }
  if (type === "checkbox") return { ...settings, [name]: checked };
  return {
    ...settings,
    [name]: NUMBER_FIELDS.includes(name) ? parseInt(value) : value
  };
};

const number = (value: number) =>
  Number.isNaN(value) ? "empty" : String(value);

// Community is saved alone, and the order in which categories were ticked means nothing.
const categoriesOf = ({ categories = [] }: GameSetting) =>
  categories.includes("Community") ? ["Community"] : [...categories].sort();

/** What each setting reads as, under the form's own label: two settings differ where these do. */
const FIELDS: [label: string, read: (settings: GameSetting) => string][] = [
  ["Lobby Name", (s) => s.name || "empty"],
  ["Lobby Visibility", (s) => (s.publicVisible ? "Public" : "Not public")],
  ["Number of Questions", (s) => number(s.numQuestions)],
  ["Time Limit", (s) => number(s.timePerQuestion)],
  ["Difficulty", (s) => number(s.difficulty)],
  ["Categories", (s) => categoriesOf(s).join(", ") || "none"],
  ["Community Mode", (s) => (s.community ? "Enabled" : "Disabled")]
];

export interface SettingsChange {
  label: string;
  saved: string;
  draft: string;
}

// Before the lobby has loaded there is nothing that could differ.
const changesBetween = (
  saved: GameSetting | null,
  draft: GameSetting | null
): SettingsChange[] =>
  saved && draft
    ? FIELDS.map(([label, read]) => ({
        label,
        saved: read(saved),
        draft: read(draft)
      })).filter((change) => change.saved !== change.draft)
    : [];

const sameValues = (a: GameSetting | null, b: GameSetting | null) =>
  Boolean(a && b) && !changesBetween(a, b).length;

/**
 * The settings form's draft. It starts over when the lobby's settings change; the same values
 * arriving again leave what the host has typed alone. `null` until the lobby has loaded.
 */
export const useSettingsDraft = (gameSettings: GameSetting | null) => {
  const [settings, setSettings] = useState(gameSettings);
  const [source, setSource] = useState(gameSettings);
  const isGuest = useIsGuest();
  const dispatch = useDispatch();
  if (source !== gameSettings) {
    setSource(gameSettings);
    if (!sameValues(source, gameSettings)) setSettings(gameSettings);
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Read the input now: the updater may run after React has restored a controlled value.
    const { name, value, checked, type } = e.target;
    // The server refuses Community to a guest: say so here rather than after Update Settings.
    if (isGuest && checked && (name === "community" || value === "Community")) {
      dispatch(
        setError({
          errorMessage: "Community mode needs an account.",
          success: false
        })
      );
      return;
    }
    setSettings((previous) =>
      withInput(previous, { name, value, checked, type })
    );
  };

  // Community is kept apart from the default categories: it is saved alone.
  const isCommunitySelected = Boolean(
    settings?.categories?.includes("Community") || settings?.community
  );

  return {
    settings,
    handleChange,
    isCommunitySelected,
    changes: changesBetween(gameSettings, settings),
    undo: () => setSettings(gameSettings)
  };
};

export type SettingsDraft = ReturnType<typeof useSettingsDraft>;
