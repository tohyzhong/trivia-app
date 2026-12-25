import React, { useEffect, useRef } from "react";
import { IoClose } from "react-icons/io5";
import "../../../styles/phone.css";
import "../../../styles/phone-sheet.css";

export interface SheetPanel {
  id: string;
  label: string;
  unread?: number;
  content: React.ReactNode;
}

interface PhoneSheetProps {
  phone: boolean;
  panels: SheetPanel[];
  open: string | null;
  onOpen: (id: string | null) => void;
}

/**
 * Panels that slide up from the bottom of a phone, one at a time, behind a tab each. On a wide
 * screen they sit where they are, with no tabs. Both widths share one tree, so a panel keeps its
 * state when the window crosses between them.
 */
const PhoneSheet: React.FC<PhoneSheetProps> = ({
  phone,
  panels,
  open,
  onOpen
}) => {
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({});
  const closers = useRef<Record<string, HTMLButtonElement | null>>({});
  const close = (id: string) => {
    onOpen(null);
    tabs.current[id]?.focus();
  };

  // The sheet is drawn before its tab, so focus goes into it rather than away from it.
  useEffect(() => {
    if (open) closers.current[open]?.focus();
  }, [open]);

  return (
    <>
      {panels.map(({ id, label, content }) => (
        <div
          key={id}
          id={`sheet-${id}`}
          className={phone ? `sheet sheet-${id}` : "sheet-inline"}
          hidden={phone && open !== id}
          role={phone ? "region" : undefined}
          aria-label={phone ? label : undefined}
          tabIndex={phone ? -1 : undefined}
          onKeyDown={(event) => phone && event.key === "Escape" && close(id)}
        >
          {phone && (
            <div className="sheet-head">
              <h2>{label}</h2>
              <button
                ref={(button) => {
                  closers.current[id] = button;
                }}
                className="icon-button"
                aria-label={`Close ${label.toLowerCase()}`}
                onClick={() => close(id)}
              >
                <IoClose />
              </button>
            </div>
          )}
          {content}
        </div>
      ))}
      {phone && (
        <div className="sheet-tabs">
          {panels.map(({ id, label, unread = 0 }) => (
            <button
              key={id}
              ref={(button) => {
                tabs.current[id] = button;
              }}
              aria-label={unread ? `${label}, ${unread} unread` : undefined}
              aria-expanded={open === id}
              aria-controls={`sheet-${id}`}
              onClick={() => onOpen(open === id ? null : id)}
            >
              {label}{" "}
              {unread > 0 && <span className="sheet-badge">{unread}</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
};

export default PhoneSheet;
