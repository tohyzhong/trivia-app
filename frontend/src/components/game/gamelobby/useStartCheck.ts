import { useState } from "react";
import { playClickSound } from "../../../utils/soundManager";
import { useSaveSettings } from "./useSaveSettings";
import type { SettingsDraft } from "./useSettingsDraft";

interface StartCheck {
  lobbyId: string;
  gameType: string;
  draft: SettingsDraft;
  busy: boolean;
  start: (before?: () => Promise<boolean>) => Promise<void>;
}

/**
 * Start, which first asks the host what to do with settings that are not saved: `question` is what
 * the dialog shows while it is asking.
 */
export const useStartCheck = ({
  lobbyId,
  gameType,
  draft,
  busy,
  start
}: StartCheck) => {
  const save = useSaveSettings(lobbyId, gameType.split("-")[1]);
  const [asking, setAsking] = useState(false);

  const onSave = async () => {
    // A second press is ignored by `start` and must not close the dialog under the first.
    let ran = false;
    await start(() => {
      ran = true;
      return save(draft.settings, draft.isCommunitySelected);
    });
    if (ran) setAsking(false);
  };
  const onUndo = () => {
    draft.undo();
    setAsking(false);
    return start();
  };

  return {
    onStart: () => {
      if (!draft.changes.length) return start();
      playClickSound();
      setAsking(true);
    },
    question: asking
      ? {
          changes: draft.changes,
          busy,
          onSave,
          onUndo,
          onKeep: () => setAsking(false)
        }
      : null
  };
};
