import React from "react";
import { FaCoins, FaLock } from "react-icons/fa";
import Aura from "../../cosmetics/Aura";
import CosmeticAvatar from "../../cosmetics/CosmeticAvatar";
import TitlePlate from "../../cosmetics/TitlePlate";
import {
  amount,
  itemName,
  lockedLine,
  prestigeOf,
  unlockOf,
  type CosmeticItem,
  type ItemState
} from "./shopCosmetics";

/** The item on a sample: a frame on an avatar, an aura on a name, a title as its plate. */
const Sample: React.FC<{ item: CosmeticItem; name: string }> = ({
  item,
  name
}) => {
  if (item.kind === "frame")
    return (
      <CosmeticAvatar frame={item.id} prestige={prestigeOf(item)} size={56} />
    );
  if (item.kind === "colour") return <Aura aura={item.id} name={name} />;
  return <TitlePlate title={item.id} />;
};

const owning = (word: string, item: CosmeticItem) =>
  unlockOf(item) ? `${word} · ${unlockOf(item)}` : word;

const Status: React.FC<{ item: CosmeticItem; state: ItemState }> = ({
  item,
  state
}) => {
  switch (state.is) {
    case "equipped":
      return (
        <span className="cosmetic-tile-owned">
          {owning("✓ Equipped", item)}
        </span>
      );
    case "owned":
      return (
        <span className="cosmetic-tile-owned">{owning("Owned", item)}</span>
      );
    case "buy":
      return (
        <span>
          <FaCoins className="coin-icon" aria-hidden="true" />
          {amount(item.price ?? 0)}
        </span>
      );
    case "short":
      return (
        <span className="cosmetic-tile-short">
          {`${amount(state.missing)} ${state.missing === 1 ? "coin" : "coins"} missing`}
        </span>
      );
    case "locked":
      return (
        <span>
          <FaLock aria-hidden="true" />
          {unlockOf(item)}
        </span>
      );
  }
};

interface ActionProps {
  item: CosmeticItem;
  state: ItemState;
  busy: boolean;
  onBuy?: (item: CosmeticItem) => void;
  onWear: (item: CosmeticItem, on: boolean) => void;
  onTopUp?: () => void;
  /** Where nothing is sold, what is for sale leads to the Shop instead. */
  onShop?: () => void;
}

/** The button a state offers: its words, its look and what it does. */
const offer = ({
  item,
  state,
  onBuy,
  onWear,
  onTopUp,
  onShop
}: Omit<ActionProps, "busy">) =>
  ({
    equipped: ["Unequip", "plain", () => onWear(item, false)],
    owned: ["Equip", "primary", () => onWear(item, true)],
    buy: onShop
      ? ["Open Shop", "plain", onShop]
      : ["Buy", "success", () => onBuy!(item)],
    short: ["Top up", "plain", onTopUp],
    locked: null
  })[state.is] as [string, string, () => void] | null;

const Action: React.FC<ActionProps> = ({ busy, ...props }) => {
  const { item, state } = props;
  const offered = offer(props);
  if (!offered)
    return state.is === "locked" ? (
      <p className="cosmetic-tile-togo">{lockedLine(item, state.toGo)}</p>
    ) : null;
  const [words, role, press] = offered;
  const name = itemName(item);
  // Leaving for the Shop or the coin top-up asks the server nothing, so no request holds it back.
  const leaves = state.is === "short" || press === props.onShop;
  return (
    <button
      type="button"
      className={`action-button ${role} cosmetic-action`}
      aria-label={
        state.is === "short" ? `${words} for ${name}` : `${words} ${name}`
      }
      // Not `disabled`: a disabled button drops the keyboard focus. The guard ignores the press.
      aria-disabled={(busy && !leaves) || undefined}
      onClick={press}
    >
      {words}
    </button>
  );
};

interface CosmeticTileProps extends ActionProps {
  sampleName: string;
  selected?: boolean;
  /** Left out where there is no preview to choose for. */
  onSelect?: (id: string) => void;
}

const CosmeticTile: React.FC<CosmeticTileProps> = ({
  sampleName,
  selected,
  onSelect,
  ...action
}) => {
  const { item, state } = action;
  const name = itemName(item);
  return (
    <li
      className={`cosmetic-tile${selected ? " cosmetic-tile--selected" : ""}`}
    >
      {onSelect && (
        <button
          type="button"
          className="cosmetic-tile-pick"
          aria-label={`Preview ${name}`}
          aria-pressed={selected}
          onClick={() => onSelect(item.id)}
        />
      )}
      <span className="cosmetic-tile-art">
        <Sample item={item} name={sampleName} />
      </span>
      <span className="cosmetic-tile-text">
        <span className="cosmetic-tile-name">{name}</span>
        <Status item={item} state={state} />
        {selected && <span className="cosmetic-tile-owned">✓ Previewing</span>}
      </span>
      <Action {...action} />
    </li>
  );
};

export default CosmeticTile;
