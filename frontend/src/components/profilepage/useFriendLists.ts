import { useCallback, useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { setError } from "../../redux/errorSlice";
import { useLatestTurn } from "../../hooks/useLatestTurn";
import { api } from "../../utils/api";

export interface Friend {
  username: string;
  profilePicture: string;
}

interface Lists {
  mutual: Friend[];
  incoming: Friend[];
}

const toLists = (data: Partial<Lists> | null): Lists => ({
  mutual: data?.mutual ?? [],
  incoming: data?.incoming ?? []
});

interface Viewing {
  username: string | undefined;
  loggedInUser: string;
  isOwner: boolean;
  renderIncoming: boolean;
}

export const useFriendLists = ({
  username,
  loggedInUser,
  isOwner,
  renderIncoming
}: Viewing) => {
  // null until the first reply for this username; `failed` tells an empty list from a missing one
  const [lists, setLists] = useState<Lists | null>(null);
  const [failed, setFailed] = useState(false);
  const startTurn = useLatestTurn();

  const navigate = useNavigate();
  const dispatch = useDispatch();

  const fetchFriends = useCallback(() => {
    const isLatest = startTurn();
    return api<Partial<Lists>>(`/api/friends/${username}/all`, {
      method: "POST",
      body: { mutual: true, incoming: isOwner }
    }).then(
      (data) => {
        if (!isLatest()) return;
        setLists(toLists(data));
        setFailed(false);
      },
      (err) => {
        if (!isLatest()) return;
        setFailed(true);
        dispatch(
          setError({ errorMessage: "Could not fetch friends", success: false })
        );
        console.error(err);
      }
    );
  }, [username, isOwner, dispatch, startTurn]);

  // Deny access to view other people's incoming friend requests
  useEffect(() => {
    if (!username || !loggedInUser) return; // Not loaded in
    if (renderIncoming && !isOwner) navigate("/noaccess");
  }, [username, loggedInUser, renderIncoming, isOwner, navigate]);

  // Apart from the check above, so switching between friends and requests asks nothing.
  useEffect(() => {
    if (!username || !loggedInUser) return;
    fetchFriends();
    // A new turn drops the reply still on its way.
    return () => {
      startTurn();
    };
  }, [username, loggedInUser, fetchFriends, startTurn]);

  return { lists, failed, fetchFriends };
};
