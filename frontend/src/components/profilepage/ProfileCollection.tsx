import React, { useState } from "react";
import { useBusy } from "../../hooks/useBusy";
import { playClickSound } from "../../utils/soundManager";
import CosmeticTile from "../game/subcomponents/CosmeticTile";
import Shop from "../game/subcomponents/Shop";
import ShopTabs from "../game/subcomponents/ShopTabs";
import {
  itemState,
  type CosmeticKind,
  type Wardrobe
} from "../game/subcomponents/shopCosmetics";
import { useCosmetics } from "../game/subcomponents/useCosmetics";
import "../../styles/Shop.css";
import "../../styles/ShopCosmetics.css";
import "../../styles/ActionButton.css";
import "../../styles/profile-collection.css";

const KINDS: [CosmeticKind, string, string][] = [
  ["frame", "Frames", "frames"],
  ["colour", "Auras", "auras"],
  ["title", "Titles", "titles"]
];

interface ProfileCollectionProps {
  username: string;
  level: number;
  /** What the player wears may have changed: the profile above is read again. */
  onWorn: () => void;
}

interface GridProps {
  wardrobe: Wardrobe;
  kind: (typeof KINDS)[number];
  level: number;
  username: string;
  busy: boolean;
  onWear: React.ComponentProps<typeof CosmeticTile>["onWear"];
  onShop: () => void;
}

/** Every item of one kind, owned or not, and how many of them are owned. */
const Grid: React.FC<GridProps> = ({
  wardrobe,
  kind: [kind, , plural],
  level,
  username,
  ...tile
}) => {
  const items = wardrobe.items.filter((item) => item.kind === kind);
  const owned = items.filter((item) => wardrobe.owned.includes(item.id));
  return (
    <>
      <p className="collection-count">
        {owned.length} of {items.length} {plural} owned
      </p>
      <ul className="collection-grid">
        {items.map((item) => (
          <CosmeticTile
            key={item.id}
            item={item}
            // Nothing is bought here, so every price reads as one the Shop can take.
            state={itemState(item, wardrobe, Infinity, level)}
            sampleName={username}
            busy={tile.busy}
            onWear={tile.onWear}
            onShop={tile.onShop}
          />
        ))}
      </ul>
    </>
  );
};

const Head: React.FC<{ onShop: () => void }> = ({ onShop }) => (
  <div className="collection-head">
    <h2 id="collection-title">Collection</h2>
    <button type="button" className="action-button plain" onClick={onShop}>
      Shop
    </button>
  </div>
);

/** The account's own collection: what it owns, what it can still get, and what it wears. */
const ProfileCollection: React.FC<ProfileCollectionProps> = ({
  username,
  level,
  onWorn
}) => {
  const [selected, setSelected] = useState<string>("frame");
  const [shopping, setShopping] = useState(false);
  const { busy, run } = useBusy();
  // The page has the profile already, and passes what the grid needs of it.
  const cosmetics = useCosmetics(username, true, run, true);
  const { wardrobe, failure, said, reload } = cosmetics;
  const openShop = () => {
    playClickSound();
    setShopping(true);
  };
  const wear: GridProps["onWear"] = async (item, on) => {
    await cosmetics.wear(item, on);
    onWorn();
  };

  return (
    <section className="collection-card" aria-labelledby="collection-title">
      <Head onShop={openShop} />
      {failure && (
        <div className="collection-failure">
          <p role="alert">{failure}</p>
          <button
            type="button"
            className="action-button primary"
            onClick={reload}
          >
            Try again
          </button>
        </div>
      )}
      {!wardrobe && !failure && <p role="status">Loading your collection…</p>}
      {wardrobe && (
        <ShopTabs
          label="Collection"
          selected={selected}
          onSelect={setSelected}
          tabs={KINDS.map((kind) => ({
            id: kind[0],
            label: kind[1],
            element: (
              <Grid
                wardrobe={wardrobe}
                kind={kind}
                level={level}
                username={username}
                busy={busy}
                onWear={wear}
                onShop={openShop}
              />
            )
          }))}
        />
      )}
      <p className="cosmetics-said" role="status">
        {said}
      </p>
      {shopping && (
        <Shop
          initialTab="cosmetics"
          onClose={() => {
            setShopping(false);
            // What was bought or put on there shows here and in the header.
            reload();
            onWorn();
          }}
        />
      )}
    </section>
  );
};

export default ProfileCollection;
