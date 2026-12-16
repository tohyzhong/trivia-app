import { useRequestAction } from "../../hooks/useRequestAction";
import type { UserProfile } from "./useProfile";

interface Acting {
  username: string;
  user: UserProfile | null;
  refresh: () => Promise<void>;
}

/** The friend and report requests of a profile, each with its own busy state. */
export const useProfileActions = ({ username, user, refresh }: Acting) => {
  const friendAction = useRequestAction();
  const reportAction = useRequestAction();

  const changeFriend = async (action: "add" | "remove") => {
    const ok = await friendAction.send<{ message: string }>(
      `/api/friends/${username}/${action}`,
      {
        method: "PUT",
        body: { friendUsername: user.username },
        fallback: "Unknown error.",
        success: (data) => data?.message || "Done.",
        failure: `Failed to ${action} friend`
      }
    );
    if (ok) refresh();
  };

  const report = (usernameToReport: string) =>
    reportAction.send("/api/profile/report", {
      method: "POST",
      body: {
        reported: usernameToReport,
        source: "profile",
        lobbyId: null,
        reasons: ["Inappropriate Username"]
      },
      success: "User reported successfully.",
      fallback: "Please try again.",
      failure: "Failed to report user"
    });

  return {
    friendBusy: friendAction.busy,
    reportBusy: reportAction.busy,
    addFriend: () => changeFriend("add"),
    deleteFriend: () => changeFriend("remove"),
    report
  };
};
