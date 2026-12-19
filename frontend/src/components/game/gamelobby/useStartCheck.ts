import { useEffect, useRef, useState } from "react";
import { playClickSound } from "../../../utils/soundManager";
import { gameModeOf, useSaveSettings } from "./useSaveSettings";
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
  const save = useSaveSettings(lobbyId, gameModeOf(gameType));
  const [asking, setAsking] = useState(false);
  const startButton = useRef<HTMLButtonElement>(null);
  const owesFocus = useRef(false);

  // New saved settings can leave nothing to ask about. Not while a save or a start runs: Start
  // could not take the focus back, and the run closes the question itself.
  if (asking && !busy && !draft.changes.length) setAsking(false);

  // Start takes the focus back once the question is gone and nothing has it disabled. Named here
  // because a browser that does not focus a clicked button has no opener to return to.
  useEffect(() => {
    if (asking || busy || !owesFocus.current) return;
    owesFocus.current = false;
    startButton.current?.focus();
  }, [asking, busy]);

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
      owesFocus.current = true;
      setAsking(true);
    },
    startButton,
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
