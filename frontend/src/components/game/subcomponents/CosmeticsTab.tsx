import React from "react";
import { FaCoins } from "react-icons/fa";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import Aura from "../../cosmetics/Aura";
import TitlePlate from "../../cosmetics/TitlePlate";
import { TOP_PRESTIGE } from "../../cosmetics/prestige";
import CosmeticTile from "./CosmeticTile";
import { useCosmetics, type Standing } from "./useCosmetics";
import {
  itemName,
  itemState,
  previewLine,
  shopSections,
  type CosmeticItem,
  type Wardrobe
} from "./shopCosmetics";
import "../../../styles/ShopCosmetics.css";
import "../../../styles/ActionButton.css";

/** The chosen item on the player, with whatever else they wear. */
const Preview: React.FC<{
  item: CosmeticItem;
  equipped: Wardrobe["equipped"];
  standing: Standing;
  username: string;
  owned: boolean;
}> = ({ item, equipped, standing, username, owned }) => {
  const worn = { ...equipped, [item.kind]: item.id };
  const title = worn.title ?? undefined;
  const { prestige, level, profilePicture } = standing;
  return (
    <section className="cosmetics-preview" aria-label="Preview">
      <p className="cosmetics-preview-heading">Preview</p>
      <Aura
        aura={worn.colour ?? undefined}
        name={username}
        large
        avatar={{
          picture: profilePicture,
          frame: worn.frame ?? undefined,
          title,
          prestige,
          // After the last prestige the level counts the endless run.
          masterLevels: prestige === TOP_PRESTIGE ? level : undefined,
          size: 96
        }}
      >
        <TitlePlate title={title} />
      </Aura>
      <p>{previewLine(itemName(item), owned)}</p>
    </section>
  );
};

interface CosmeticsTabProps {
  cosmetics: ReturnType<typeof useCosmetics>;
  busy: boolean;
  onTopUp: () => void;
}

/** A reload that failed leaves the list as it was, and says so. */
const Failure: React.FC<{ message: string; onRetry: () => void }> = ({
  message,
  onRetry
}) => (
  <div className="cosmetics-failure">
    <p role="alert">{message}</p>
    <button
      type="button"
      className="action-button primary cosmetic-action"
      onClick={onRetry}
    >
      Try again
    </button>
  </div>
);

/** The cosmetics for sale and those levels give, with a preview of the chosen one. */
const CosmeticsTab: React.FC<CosmeticsTabProps> = ({
  cosmetics,
  busy,
  onTopUp
}) => {
  const username = useSelector((state: RootState) => state.user.username);
  const { coins, wardrobe, standing, failure, chosen, said, reload } =
    cosmetics;

  if (failure && !wardrobe)
    return <Failure message={failure} onRetry={reload} />;
  if (!wardrobe) return <p role="status">Loading cosmetics…</p>;

  const sections = shopSections(wardrobe.items);
  const listed = sections.flatMap((section) => section.items);
  const selected = listed.find((item) => item.id === chosen) ?? listed[0];
  const name = username || "You";

  return (
    <>
      {failure && <Failure message={failure} onRetry={reload} />}
      <p className="cosmetics-said" role="status">
        {said}
      </p>
      <div className="cosmetics-shop">
        {selected && (
          <Preview
            item={selected}
            equipped={wardrobe.equipped}
            standing={standing}
            username={name}
            owned={wardrobe.owned.includes(selected.id)}
          />
        )}
        <div className="cosmetics-list">
          {sections.map((section) => (
            <section key={section.heading} className="cosmetics-section">
              <header>
                <h3>{section.heading}</h3>
                <span className="cosmetics-note">
                  {section.priced && (
                    <FaCoins className="coin-icon" aria-hidden="true" />
                  )}
                  {section.note}
                </span>
              </header>
              <ul>
                {section.items.map((item) => (
                  <CosmeticTile
                    key={item.id}
                    item={item}
                    state={itemState(item, wardrobe, coins, standing.level)}
                    sampleName={name}
                    selected={item === selected}
                    busy={busy}
                    onSelect={cosmetics.choose}
                    onBuy={cosmetics.buy}
                    onWear={cosmetics.wear}
                    onTopUp={onTopUp}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </>
  );
};

export default CosmeticsTab;
