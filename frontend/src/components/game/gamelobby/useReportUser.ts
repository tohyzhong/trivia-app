import { useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import { api, ApiError, failureOf } from "../../../utils/api";

/** Sends a report of a lobby player; `onReported` runs once the server has taken it. */
export const useReportUser = (
  username: string,
  lobbyId: string,
  onReported: () => void
) => {
  const dispatch = useDispatch();
  const [reportSending, setReportSending] = useState(false);

  const submit = async (reasons: string[]) => {
    // TODO: Implement report submission logic for different report types
    setReportSending(true);
    try {
      await api("/api/profile/report", {
        method: "POST",
        body: { reported: username, source: "lobby", lobbyId, reasons }
      });
      dispatch(
        setError({
          errorMessage: "User reported successfully.",
          success: true
        })
      );
      onReported();
    } catch (err) {
      console.error("Error reporting user:", err);
      // Status 0: no answer came, so nothing was refused.
      const refused = err instanceof ApiError && err.status !== 0;
      const what = refused ? "Failed to report user" : "Error reporting user";
      dispatch(
        setError({
          errorMessage: `${what}: ${failureOf(err, String(err))}`,
          success: false
        })
      );
    }
    setReportSending(false);
  };

  return { reportSending, submit };
};
