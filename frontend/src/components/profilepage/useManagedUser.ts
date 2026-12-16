import { useCallback, useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { setError } from "../../redux/errorSlice";
import { useLatestTurn } from "../../hooks/useLatestTurn";
import { api } from "../../utils/api";
import { sameUser } from "./sameUser";

export interface ManageUserProfile {
  username: string;
  role: string;
  profilePicture: string;
  verified: boolean;
  chatBan: boolean;
  gameBan: boolean;
}

interface Viewer {
  paramUsername: string | undefined;
  username: string;
  role: string;
}

/** The managed account, or why this viewer may not manage it. */
export const useManagedUser = ({ paramUsername, username, role }: Viewer) => {
  const [user, setUser] = useState<ManageUserProfile>(null);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  // Who may not manage this account: send them back, and load nothing for them.
  const turnedAway =
    role === "user"
      ? "Unauthorised attempt."
      : sameUser(username, paramUsername)
        ? "You cannot manage your own account's status"
        : null;

  useEffect(() => {
    if (!turnedAway) return;
    dispatch(setError({ errorMessage: turnedAway, success: false }));
    navigate(`/profile/${paramUsername}`);
  }, [turnedAway, paramUsername, dispatch, navigate]);

  // Fetch user info. Only the latest request may set the page; a failure after the first load
  // is shown but keeps the admin on the page. Returns what the server holds, or null.
  const startTurn = useLatestTurn();
  const fetchUser = useCallback(
    (firstLoad = false) => {
      const isLatest = startTurn();
      return api<ManageUserProfile>(
        `/api/profile/manage/${paramUsername}`
      ).then(
        (fresh) => {
          if (!isLatest()) return null;
          setUser(fresh);
          return fresh;
        },
        (error: Error) => {
          if (!isLatest()) return null;
          dispatch(
            setError({
              errorMessage: `Error fetching user data: ${error.message}`,
              success: false
            })
          );
          if (firstLoad) navigate("/profile");
          return null;
        }
      );
    },
    // `navigate` changes with the path; this page is remounted per username, so no extra fetch.
    [paramUsername, dispatch, navigate, startTurn]
  );

  useEffect(() => {
    if (!paramUsername || turnedAway) return;
    fetchUser(true);
    // A new turn drops the reply still on its way.
    return () => {
      startTurn();
    };
  }, [paramUsername, turnedAway, fetchUser, startTurn]);

  return { user, turnedAway, fetchUser };
};
