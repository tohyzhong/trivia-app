import { useSelector } from "react-redux";
import { RootState } from "../redux/store";

/** Whether the player on screen is a guest: a name to play under and no account. */
export const useIsGuest = () =>
  useSelector((state: RootState) => state.user.role === "guest");
