import { useCooldown } from "../../hooks/useCooldown";
import { useRequestAction } from "../../hooks/useRequestAction";

/** What the email, password and deletion sections are given. */
export interface SectionProps {
  username: string;
  currentPassword: string;
  /** Called after the server accepted the request. */
  onSent: () => void;
}

interface AccountRequestOptions {
  path: string;
  /** Storage key of the wait between requests; the player's name is added so each player has their own. */
  cooldownKey: string;
  username: string;
  currentPassword: string;
  success: string;
  fallback: string;
  /** Called after the server accepted the request. */
  onSent: () => void;
}

/** A settings request that needs the current password: one at a time, with a wait before the next. */
export const useAccountRequest = ({
  path,
  cooldownKey,
  username,
  currentPassword,
  success,
  fallback,
  onSent
}: AccountRequestOptions) => {
  const { busy, send } = useRequestAction();
  const { remaining, triggerCooldown } = useCooldown(
    `${cooldownKey}:${username}`,
    60000
  );

  const request = async (extra: Record<string, string> = {}) => {
    const sent = await send(`/api/settings/${path}`, {
      method: "POST",
      body: { username, currentPassword, ...extra },
      success,
      fallback
    });
    if (!sent) return;
    onSent();
    triggerCooldown();
  };

  return { busy, remaining, request };
};
