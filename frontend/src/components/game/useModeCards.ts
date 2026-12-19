import { useAskForAccount } from "../../hooks/useAskForAccount";
import { useIsGuest } from "../../hooks/useIsGuest";
import { modes } from "./gameModes";

/** The main page's cards: a guest's Multiplayer card says why it is locked and leads to sign-up. */
export const useModeCards = (onSelect: (name: string) => void) => {
  const isGuest = useIsGuest();
  const askForAccount = useAskForAccount();

  return modes.map((mode) =>
    isGuest && mode.name === "Multiplayer Mode"
      ? {
          ...mode,
          description: "Co-op and versus need an account.",
          // One line: a phone's card is too narrow for a button label that wraps.
          buttonText: "Sign\u00a0up",
          locked: true,
          onSelect: () =>
            askForAccount("Create a free account to play with others.")
        }
      : { ...mode, onSelect }
  );
};
