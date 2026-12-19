import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { setError } from "../../redux/errorSlice";
import { useIsGuest } from "../../hooks/useIsGuest";
import { modes } from "./gameModes";

/** The main page's cards: a guest's Multiplayer card says why it is locked and leads to sign-up. */
export const useModeCards = (onSelect: (name: string) => void) => {
  const isGuest = useIsGuest();
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const askForAccount = () => {
    dispatch(
      setError({
        errorMessage: "Create a free account to play with others.",
        success: false
      })
    );
    navigate("/auth/signup");
  };

  return modes.map((mode) =>
    isGuest && mode.name === "Multiplayer Mode"
      ? {
          ...mode,
          description: "Co-op and versus need an account.",
          // One line: a phone's card is too narrow for a button label that wraps.
          buttonText: "Sign\u00a0up",
          locked: true,
          onSelect: askForAccount
        }
      : { ...mode, onSelect }
  );
};
