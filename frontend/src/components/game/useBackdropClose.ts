import { useEffect } from "react";

/** Runs `close` on a mouse press inside `backdrop` that misses `dialog`. */
export const useBackdropClose = (
  backdrop: string,
  dialog: string,
  close: () => void
) => {
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest(backdrop) && !target.closest(dialog)) close();
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [backdrop, dialog, close]);
};
