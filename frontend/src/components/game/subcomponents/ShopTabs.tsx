import React from "react";

export interface ShopTab {
  id: string;
  label: string;
  element: React.ReactNode;
}

interface ShopTabsProps {
  tabs: ShopTab[];
  selected: string;
  onSelect: (id: string) => void;
  /** What the tabs are sections of. */
  label?: string;
}

// Where each key takes the selection from the tab at `index` of `count`; the ends wrap.
const MOVES: Record<string, (index: number, count: number) => number> = {
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  ArrowRight: (index, count) => (index + 1) % count,
  Home: () => 0,
  End: (_index, count) => count - 1
};

/**
 * A tab strip and the selected tab's panel. Only the selected element is mounted. One tab is in the
 * tab order; the arrow keys, Home and End move from it, selecting as they go.
 */
const ShopTabs: React.FC<ShopTabsProps> = ({
  tabs,
  selected,
  onSelect,
  label = "Shop sections"
}) => {
  const move = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // With a modifier the key is the browser's: Alt and an arrow goes back a page.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if (!Object.hasOwn(MOVES, event.key)) return;
    event.preventDefault();
    const index = tabs.findIndex((tab) => tab.id === selected);
    const next = MOVES[event.key](index, tabs.length);
    (event.currentTarget.children[next] as HTMLElement).focus();
    onSelect(tabs[next].id);
  };

  return (
    <>
      <div
        className="shop-tabs"
        role="tablist"
        aria-label={label}
        onKeyDown={move}
      >
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="shop-tab"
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
      <div
        className="shop-panel"
        role="tabpanel"
        id={`panel-${selected}`}
        aria-labelledby={`tab-${selected}`}
      >
        {tabs.find((tab) => tab.id === selected)?.element}
      </div>
    </>
  );
};

export default ShopTabs;
