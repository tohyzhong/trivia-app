import { RefObject, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { api } from "../../utils/api";
import { useBusy } from "../../hooks/useBusy";
import type { ManageUserProfile } from "./useManagedUser";

export type SubmitBan = (
  path: "chatban" | "ban",
  flag: "chatBan" | "gameBan",
  reason: string,
  label: string
) => Promise<boolean>;

interface Managed {
  user: ManageUserProfile | null;
  fetchUser: () => Promise<ManageUserProfile | null>;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export const useStaffActions = ({ user, fetchUser, headingRef }: Managed) => {
  const dispatch = useDispatch();
  // A ban or a role change needs a fresh authenticator code (or an unused recovery code), good once,
  // so only one of them runs at a time.
  const action = useBusy();
  const [mfaCode, setMfaCode] = useState<string>("");
  const refuse = (errorMessage: string) => {
    dispatch(setError({ errorMessage, success: false }));
    return true;
  };
  const needCode = () =>
    !mfaCode.trim() && refuse("Enter your authenticator code first.");

  // The server decides what the page shows: refetch after every attempt, whatever its outcome,
  // because a ban can be saved even when the email about it fails.
  const submitBan: SubmitBan = async (path, flag, reason, label) => {
    if (needCode()) return false;
    if (!reason.trim()) {
      refuse("Enter a reason first.");
      return false;
    }
    const banned = user[flag];
    try {
      await api(`/api/profile/${path}`, {
        method: "POST",
        body: {
          bannedUser: user.username,
          reason: reason.trim(),
          unban: banned,
          mfaCode: mfaCode.trim()
        }
      });
      dispatch(
        setError({
          errorMessage: `User successfully ${banned ? "un" : ""}banned`,
          success: true
        })
      );
    } catch (err) {
      dispatch(
        setError({
          errorMessage: `${label}: ${(err as Error).message}`,
          success: false
        })
      );
    }
    setMfaCode("");
    const fresh = await fetchUser();
    // The ban flipped (even if the request reported a failure): its reason is spent.
    return Boolean(fresh && fresh[flag] !== banned);
  };

  const changeRole = (newRole: string) =>
    action.run(async () => {
      if (needCode()) return;
      try {
        const data = await api<{ message?: string } | null>(
          `/api/profile/updaterole/${user.username}`,
          { method: "PUT", body: { role: newRole, mfaCode: mfaCode.trim() } }
        );
        dispatch(
          setError({
            errorMessage: data?.message || `User role updated to ${newRole}`,
            success: true
          })
        );
      } catch (err) {
        dispatch(
          setError({ errorMessage: (err as Error).message, success: false })
        );
      }
      setMfaCode("");
      await fetchUser();
      // The role buttons change with the role: keep the keyboard player's place on the page.
      headingRef.current?.focus();
    });

  return { action, mfaCode, setMfaCode, submitBan, changeRole };
};
