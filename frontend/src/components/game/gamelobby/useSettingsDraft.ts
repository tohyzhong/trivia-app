import React, { useState } from "react";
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

/** The settings form's draft, which starts over whenever the lobby's settings arrive anew. */
export const useSettingsDraft = (gameSettings: GameSetting) => {
  const [settings, setSettings] = useState<GameSetting>(gameSettings);
  const [source, setSource] = useState<GameSetting>(gameSettings);
  if (source !== gameSettings) {
    setSource(gameSettings);
    setSettings(gameSettings);
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Read the input now: the updater may run after React has restored a controlled value.
    const { name, value, checked, type } = e.target;
    setSettings((previous) =>
      withInput(previous, { name, value, checked, type })
    );
  };

  const inCommunityCategory = settings.categories?.includes("Community");
  // Community is kept apart from the default categories: it is saved alone.
  const isCommunitySelected = Boolean(
    inCommunityCategory || settings.community
  );
  const settingsChanged =
    JSON.stringify(gameSettings) !==
    JSON.stringify({
      ...settings,
      categories: inCommunityCategory ? ["Community"] : settings.categories
    });

  return { settings, handleChange, isCommunitySelected, settingsChanged };
};
