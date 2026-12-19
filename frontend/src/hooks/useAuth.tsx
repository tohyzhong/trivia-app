import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { setUser, setGuest, logout } from "../redux/userSlice";
import { RootState } from "../redux/store";
import { useLocation } from "react-router-dom";
import { api, ApiError } from "../utils/api";
import { useEndSession } from "./useEndSession";
import { useLatestTurn } from "./useLatestTurn";

// While the page stays open, a session that ended (password change, ban, expiry) is noticed within this time.
const SESSION_CHECK_INTERVAL = 2 * 60 * 1000;

/** What `/api/auth/me` answers: the account, the guest, or `guest` with no name for no session. */
export type Me =
  | { guest: true; username?: string }
  | ({ guest: false } & Parameters<typeof setUser>[0]);

/**
 * Keeps the signed-in user in step with the server: once on every page change and every 2 minutes.
 * Only the server answering 401, or that there is no session, signs the player out. Returns whether
 * the first check has finished.
 */
const useAuth = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const endSession = useEndSession();
  const signedIn = Boolean(
    useSelector((state: RootState) => state.user.username)
  );
  const [isAuthChecked, setIsAuthChecked] = useState(false);
  // An answer to an earlier check must not overwrite a newer one.
  const startTurn = useLatestTurn();

  const syncSession = useCallback(
    async (onEnded: () => void) => {
      const isLatest = startTurn();
      try {
        const me = await api<Me>("/api/auth/me");
        if (!isLatest()) return;
        // A guest answer to a remembered player means the browser has dropped their cookie.
        if (me.guest !== true) dispatch(setUser(me));
        else if (me.username) dispatch(setGuest(me.username));
        else onEnded();
      } catch (err) {
        // Only the server ending the session signs the player out. A request that did not get an
        // answer (cancelled by navigation, offline) or a server error says nothing about the session.
        if (!(err instanceof ApiError && err.status === 401))
          console.warn("Auth check failed:", err);
        else if (isLatest()) onEnded();
      } finally {
        // An answer to an earlier check says nothing yet: wait for the latest one.
        if (isLatest()) setIsAuthChecked(true);
      }
    },
    [dispatch, startTurn]
  );

  useEffect(() => {
    // On a page change a protected page sends a signed-out visitor to sign in by itself.
    syncSession(() => dispatch(logout()));
  }, [location.pathname, dispatch, syncSession]);

  useEffect(() => {
    if (!signedIn) return;
    const interval = setInterval(
      () => syncSession(endSession),
      SESSION_CHECK_INTERVAL
    );
    return () => clearInterval(interval);
  }, [signedIn, syncSession, endSession]);

  return isAuthChecked;
};

export default useAuth;
