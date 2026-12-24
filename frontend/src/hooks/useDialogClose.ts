import { useEffect, useRef } from "react";

/**
 * Escape closes a non-native dialog, focus moves into it on open and back to
 * the control that had focus when it unmounts. Pass `active` false to stay idle.
 */
export const useDialogClose = <T extends HTMLElement>(
  onClose: () => void,
  active = true
): React.RefObject<T | null> => {
  const dialogRef = useRef<T | null>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!active) return;
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener?.isConnected) opener.focus();
    };
  }, [active]);

  return dialogRef;
};
