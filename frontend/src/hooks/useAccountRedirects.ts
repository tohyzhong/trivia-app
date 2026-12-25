import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { RootState } from "../redux/store";
import { setError } from "../redux/errorSlice";
import { loginUrlFor, withReturnPath } from "../utils/returnPath";
import { isLobbyId } from "../utils/lobbyId";
import { useIsGuest } from "./useIsGuest";

const AUTH_FREE_ROUTES = [
  "/auth",
  "/about",
  "/settings/verify-action",
  "/contact"
];
const VERIFIED_FREE_ROUTES = AUTH_FREE_ROUTES.concat(["/settings"]);

/** A lobby's own address, `/play/<id>`, which shows the lobby and its match. */
export const isLobbyPage = (pathname: string) => {
  const [, section, lobbyId] = pathname.split("/");
  return section === "play" && isLobbyId(lobbyId);
};

// The router ignores case, so these do too. Any other address is left to the app's own pages.
const ACCOUNT_PAGES =
  /^\/(?:profile|settings(?!\/verify-action)|leaderboard|question-request|play\/(?:lobbies|join))(?:\/|$)/i;
const INVITE_LINK = /^\/play\/join\//i;

/** Whether a page takes an account: a guest has the home page, a solo game and what anyone can read. */
export const isClosedToGuest = (pathname: string) =>
  ACCOUNT_PAGES.test(pathname);

/**
 * Moves a player off a page their account may not use: an unverified or game-banned one to the
 * settings, a guest to sign up, a signed-out visitor to sign in.
 */
export const useAccountRedirects = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const verified = useSelector((state: RootState) => state.user.verified);
  const username = useSelector((state: RootState) => state.user.username);
  const isGameBanned = useSelector((state: RootState) => state.user.gameBan);
  const isGuest = useIsGuest();

  useEffect(() => {
    if (!isGuest || !isClosedToGuest(location.pathname)) return;
    const invited = INVITE_LINK.test(location.pathname);
    dispatch(
      setError({
        errorMessage: invited
          ? "Create a free account to play with others."
          : "Create a free account to use that page.",
        success: false
      })
    );
    // An invite is worth coming back to once they have an account.
    navigate(
      invited
        ? withReturnPath("/auth/signup", location.pathname + location.search)
        : "/auth/signup",
      { replace: true }
    );
  }, [isGuest, location.pathname, location.search, navigate, dispatch]);

  useEffect(() => {
    if (
      (verified === false || isGameBanned) &&
      !VERIFIED_FREE_ROUTES.some((route) =>
        location.pathname.startsWith(route)
      ) &&
      location.pathname !== "/"
    ) {
      dispatch(
        setError({
          errorMessage:
            verified === false
              ? "You need to verify your account before accessing this feature!"
              : "Your account is currently banned from the game.",
          success: false
        })
      );
      navigate("/settings", { replace: true });
    }
  }, [verified, location.pathname, navigate, isGameBanned, dispatch]);

  useEffect(() => {
    if (
      username === undefined &&
      !AUTH_FREE_ROUTES.some((route) => location.pathname.startsWith(route)) &&
      location.pathname !== "/"
    ) {
      navigate(loginUrlFor(location.pathname + location.search), {
        replace: true
      });
    }
  }, [username, location.pathname, location.search, navigate]);
};
