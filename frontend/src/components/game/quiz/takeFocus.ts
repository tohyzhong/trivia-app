/**
 * Moves focus to `target` when what held it in the round has gone or been closed, and never away
 * from another part of the page.
 */
export function takeFocus(target: HTMLElement | null) {
  const held = document.activeElement;
  if (held === document.body || target?.closest(".twentyq")?.contains(held))
    target?.focus();
}
