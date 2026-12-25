import { useCallback, useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { useLatestTurn } from "../../hooks/useLatestTurn";
import { api, ApiError } from "../../utils/api";
import type { Friend } from "./useFriendLists";
import type { Equipped } from "../cosmetics/badge";

const LOAD_FAILED = "Could not load this profile";

// A banned profile is answered with 403 and its own wording; everything else is a missing or a failed load.
const noticeFor = (error: unknown) => {
  if (!(error instanceof ApiError)) return LOAD_FAILED;
  if (error.status === 403) return error.message;
  if (error.status === 401 || error.status === 404) return "Profile not found";
  return LOAD_FAILED;
};

export type Stats = { [key: string]: number };

/** The prestige on offer, as the server rules it. */
export interface NextPrestige {
  /** 1 to the last. */
  number: number;
  level: number;
  /** What it pays at least: the levels climbed again pay their own. */
  coins: number;
  xpMultiplier: number;
  /** The level the one after it needs; null after the last. */
  levelAfter: number | null;
}

export interface UserProfile {
  username: string;
  currency: number;
  profilePicture: string;
  level: number;
  xp: number;
  /** The XP the level takes in all, not what is left of it. */
  xpToNext: number;
  prestige: number;
  equipped?: Equipped;
  /** What every XP point counts for now. */
  xpMultiplier: number;
  nextPrestige: NextPrestige | null;
  // Only the owner and staff are sent the role and the ban flags.
  role?: string;
  gameBan?: boolean;
  chatBan?: boolean;
  friends: Friend[];
  isFriend: boolean;
  requestSent: boolean;
  requestReceived: boolean;
  classicStats: Stats;
  knowledgeStats: Stats;
}

export const useProfile = (username: string) => {
  const dispatch = useDispatch();
  const [user, setUserProfile] = useState<UserProfile | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // The previous profile must not stay shown, or acted on, under the new address.
  const [shownFor, setShownFor] = useState(username);
  if (shownFor !== username) {
    setShownFor(username);
    if (username) {
      setUserProfile(null);
      setNotice(null);
    }
  }

  // Only the newest request may update the page: a slower reply for an earlier profile is dropped.
  const startTurn = useLatestTurn();

  // Retrieve profile details. A failed refresh keeps the page that is already shown.
  const fetchProfile = useCallback(
    (firstLoad = false) => {
      const isLatest = startTurn();
      return api<UserProfile>(`/api/profile/${username}`).then(
        (profile) => {
          if (!isLatest()) return;
          setUserProfile(profile);
          setNotice(null);
        },
        (error: Error) => {
          if (!isLatest()) return;
          if (!firstLoad) {
            dispatch(
              setError({
                errorMessage: `Could not refresh the profile: ${error.message}`,
                success: false
              })
            );
            return;
          }
          setUserProfile(null);
          setNotice(noticeFor(error));
        }
      );
    },
    [username, dispatch, startTurn]
  );

  useEffect(() => {
    if (!username) return;
    fetchProfile(true);
    // A new turn drops the reply still on its way.
    return () => {
      startTurn();
    };
  }, [username, fetchProfile, startTurn]);

  return { user, notice, fetchProfile };
};
