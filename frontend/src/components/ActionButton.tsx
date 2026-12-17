import React from "react";
import Spinner from "./Spinner";
import "../styles/ActionButton.css";

interface ActionButtonProps {
  /** Left out for a `submit` button: the form's own submit handler runs instead. */
  onClick?: () => void;
  /** A request is running: the button shows the spinner and ignores clicks, but keeps keyboard focus. */
  busy?: boolean;
  /** The action is not available (a wait, a missing field): the button is really disabled. */
  disabled?: boolean;
  type?: "button" | "submit";
  /** A look of the button's own, by role; without one the page styles it. */
  variant?: "primary" | "success" | "danger" | "plain";
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/** A button that starts a request: dimmed and inert while it runs, with the spinner. */
const ActionButton: React.FC<ActionButtonProps> = ({
  onClick,
  busy = false,
  disabled = false,
  type = "button",
  variant,
  className,
  style,
  children
}) => (
  <button
    type={type}
    // The pages' stylesheets dim a button by this class.
    className={[
      variant && `action-button ${variant}`,
      className,
      (busy || disabled) && "disabled"
    ]
      .filter(Boolean)
      .join(" ")}
    style={style}
    onClick={busy ? undefined : onClick}
    disabled={disabled}
    // Not `disabled`: a disabled button drops the keyboard focus the player is working from.
    aria-disabled={busy || undefined}
    aria-busy={busy}
  >
    {children}
    {busy && <Spinner />}
  </button>
);

export default ActionButton;
