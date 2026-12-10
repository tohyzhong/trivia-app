import { RefObject } from "react";
import { useRequestAction } from "../../hooks/useRequestAction";

interface Responding {
  loggedInUser: string;
  renderIncoming: boolean;
  refetch: () => Promise<void>;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

/** Accept, decline and remove: one at a time, each followed by a fresh list. */
export const useFriendResponses = ({
  loggedInUser,
  renderIncoming,
  refetch,
  headingRef
}: Responding) => {
  const { busy, send } = useRequestAction();

  const respond = async (
    operation: "add" | "remove",
    friendUsername: string,
    success: string,
    failure: string
  ) => {
    await send(`/api/friends/${loggedInUser}/${operation}`, {
      method: "PUT",
      body: { friendUsername },
      success,
      failure,
      fallback: "Please try again."
    });
    await refetch(); // Reset friends info
    // The clicked row is gone: keep the keyboard player's place on the page.
    headingRef.current?.focus();
  };

  const accept = (friendUsername: string) =>
    respond(
      "add",
      friendUsername,
      `You are now friends with ${friendUsername}`,
      "Unable to accept the friend request"
    );

  const decline = (friendUsername: string) =>
    respond(
      "remove",
      friendUsername,
      renderIncoming ? "Friend request ignored." : "Friend removed.",
      "Unable to update the friend list"
    );

  return { busy, accept, decline };
};
