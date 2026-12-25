import React from "react";

export interface DashboardTab {
  id: string;
  label: string;
  element: React.ReactNode;
  /** Stays mounted while another tab is shown, so what was typed in it is still there. */
  keepMounted?: boolean;
}

interface DashboardTabsProps {
  tabs: DashboardTab[];
  selected: string;
  onSelect: (id: string) => void;
}

// Where each key takes the selection from the tab at `index` of `count`; the ends wrap.
const MOVES: Record<string, (index: number, count: number) => number> = {
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  ArrowRight: (index, count) => (index + 1) % count,
  Home: () => 0,
  End: (_index, count) => count - 1
};

/**
 * A tab strip and the selected tab's panel. An element is mounted while its tab is selected, or
 * always with `keepMounted`. One tab is in the tab order; the arrow keys, Home and End move the
 * focus along the strip, and Enter or Space selects, so passing over a tab loads nothing.
 */
const DashboardTabs: React.FC<DashboardTabsProps> = ({
  tabs,
  selected,
  onSelect
}) => {
  const move = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // With a modifier the key is the browser's: Alt+Left goes back a page.
    const { altKey, ctrlKey, metaKey, shiftKey } = event;
    const modified = altKey || ctrlKey || metaKey || shiftKey;
    if (modified || !Object.hasOwn(MOVES, event.key)) return;
    event.preventDefault();
    const buttons = Array.from(event.currentTarget.children) as HTMLElement[];
    const index = buttons.indexOf(event.target as HTMLElement);
    buttons[MOVES[event.key](index, tabs.length)].focus();
  };

  return (
    <>
      <div
        className="dashboard-tabs"
        role="tablist"
        aria-label="Dashboard sections"
        onKeyDown={move}
      >
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={id === selected}
            aria-controls={id === selected ? `panel-${id}` : undefined}
            tabIndex={id === selected ? 0 : -1}
            onClick={() => onSelect(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tabs
        .filter(({ id, keepMounted }) => id === selected || keepMounted)
        .map(({ id, element }) => (
          <div
            key={id}
            className="dashboard-panel"
            role="tabpanel"
            id={`panel-${id}`}
            aria-labelledby={`tab-${id}`}
            hidden={id !== selected}
          >
            {element}
          </div>
        ))}
    </>
  );
};

export default DashboardTabs;
