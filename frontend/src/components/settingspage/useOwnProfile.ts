import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { api } from "../../utils/api";
import type { UserProfile } from "./AccountSection";

export const useOwnProfile = (username: string) => {
  const dispatch = useDispatch();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!username) return;
    // The signal drops an answer for a player who has since signed out or switched.
    const controller = new AbortController();
    api<UserProfile>(`/api/profile/${username}`, {
      signal: controller.signal
    })
      .then((profile) => {
        setUser(profile);
        setLoadFailed(false);
      })
      .catch((error: Error) => {
        if (controller.signal.aborted) return;
        setLoadFailed(true);
        dispatch(
          setError({
            errorMessage: `Could not load your profile: ${error.message}`,
            success: false
          })
        );
      });
    return () => controller.abort();
  }, [username, dispatch]);

  return { user, setUser, loadFailed };
};
