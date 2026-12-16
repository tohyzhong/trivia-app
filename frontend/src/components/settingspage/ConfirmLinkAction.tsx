import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { logout } from "../../redux/userSlice";
import { api, ApiError } from "../../utils/api";
import { messageOf } from "../../utils/messageOf";
import { useLogoutRequest } from "./useLogoutRequest";

// The server answers these when the link itself is refused; trying again cannot help.
const REFUSED_LINK = [400, 404];

interface ConfirmLinkActionProps {
  action: string;
  token: string;
  prompt: string;
  report: (text: string, isError: boolean) => void;
}

// A link that needs one click: its prompt and button, gone once the request is sent.
const ConfirmLinkAction: React.FC<ConfirmLinkActionProps> = ({
  action,
  token,
  prompt,
  report
}) => {
  const dispatch = useDispatch();
  const endSession = useLogoutRequest();
  const [sent, setSent] = useState(false);

  const handleConfirm = async () => {
    setSent(true);
    try {
      const result = await api(
        action === "verify"
          ? "/api/auth/verify"
          : "/api/settings/verify-action",
        {
          method: "POST",
          body: action === "verify" ? { token } : { token, action },
          fallback: "Error verifying action"
        }
      );
      report(messageOf(result, "Error verifying action"), false);

      // The page keeps the result in view: it is the only proof the request went through.
      if (action === "delete-account") await endSession();
      // The server ended every session of the account with the new address: this browser's too.
      if (action === "change-email") dispatch(logout());
    } catch (err) {
      report((err as Error).message || "Error verifying action", true);
      if (!(err instanceof ApiError && REFUSED_LINK.includes(err.status)))
        setSent(false);
    }
  };

  if (sent) return null;
  return (
    <>
      <p>{prompt}</p>
      <button type="button" onClick={handleConfirm}>
        Confirm
      </button>
    </>
  );
};

export default ConfirmLinkAction;
