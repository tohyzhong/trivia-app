import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaCoins } from "react-icons/fa";
import { GiShoppingCart } from "react-icons/gi";
import "../../../styles/Shop.css";
import { IoClose } from "react-icons/io5";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { showInDialog } from "../../../redux/errorSlice";
import { motion } from "framer-motion";
import ErrorPopup from "../../authentication/subcomponents/ErrorPopup";
import GameBanNotice from "../../GameBanNotice";
import { powerups, topups } from "./shopItems";
import { amount } from "./shopCosmetics";
import { useShopActions } from "./useShopActions";
import { useCosmetics } from "./useCosmetics";
import CosmeticsTab from "./CosmeticsTab";
import ShopTabs from "./ShopTabs";

type ShopActions = ReturnType<typeof useShopActions>;

const TopUps: React.FC<Pick<ShopActions, "busy" | "handleTopUp">> = ({
  busy,
  handleTopUp
}) => (
  <div className="section">
    <h3 className="section-title">Top Up</h3>
    {topups.map((item) => (
      <button
        type="button"
        key={item.amount}
        className="shop-item topup"
        // Not `disabled`: a disabled button drops the keyboard focus. The guard ignores the press.
        aria-disabled={busy || undefined}
        onClick={() => handleTopUp(item)}
      >
        <span className="topup-amount">
          {item.amount} <FaCoins className="coin-icon" />
        </span>
        <span className="topup-price bold">{item.price}</span>
      </button>
    ))}
  </div>
);

const PowerUps: React.FC<{
  busy: boolean;
  onBuy: (item: (typeof powerups)[number]) => void;
}> = ({ busy, onBuy }) => (
  <div className="section">
    <h3 className="section-title">Power-ups</h3>
    {powerups.map((item) => (
      <div className="shop-item powerup" key={item.name}>
        <div className="powerup-icon">{item.image}</div>
        <div className="powerup-info">
          <div className="bold">{item.name}</div>
          <div className="desc">{item.description}</div>
        </div>
        <button
          type="button"
          className="powerup-button"
          aria-disabled={busy || undefined}
          onClick={() => onBuy(item)}
        >
          {item.cost} <FaCoins className="coin-icon" />
        </button>
      </div>
    ))}
  </div>
);

/**
 * What an account that may buy sees: one section of the Shop at a time. The requests live here, so
 * one guard covers them all and a change of tab forgets none.
 */
const Offers: React.FC<{ initialTab: string }> = ({ initialTab }) => {
  const [tab, setTab] = useState(initialTab);
  const username = useSelector((state: RootState) => state.user.username);
  const { busy, run, handleTopUp, handlePurchase } = useShopActions();
  const cosmetics = useCosmetics(username, tab === "cosmetics", run);

  const toCoins = () => {
    setTab("coins");
    // The button pressed goes with its tab: the keyboard goes where the player was sent.
    document.getElementById("tab-coins")?.focus();
  };

  return (
    <ShopTabs
      selected={tab}
      onSelect={setTab}
      tabs={[
        {
          id: "powerups",
          label: "Power-ups",
          element: (
            <PowerUps
              busy={busy}
              onBuy={(item) => handlePurchase(item, cosmetics.reload)}
            />
          )
        },
        {
          id: "cosmetics",
          label: "Cosmetics",
          element: (
            <CosmeticsTab cosmetics={cosmetics} busy={busy} onTopUp={toCoins} />
          )
        },
        {
          id: "coins",
          label: "Coins",
          element: <TopUps busy={busy} handleTopUp={handleTopUp} />
        }
      ]}
    />
  );
};

/** A modal dialog: the browser keeps focus inside, and the page behind out of reach. */
const Shop = ({
  onClose,
  initialTab = "powerups"
}: {
  onClose: () => void;
  initialTab?: string;
}) => {
  const gameBanned = useSelector((state: RootState) => state.user.gameBan);
  const currency = useSelector((state: RootState) => state.lobby.currency);
  const notice = useSelector((state: RootState) => state.error);
  const dialog = useRef<HTMLDialogElement>(null);
  const dispatch = useDispatch();

  useLayoutEffect(() => {
    dispatch(showInDialog(true));
    return () => {
      dispatch(showInDialog(false));
    };
  }, [dispatch]);

  // Closed before removal, so it hands focus back to what opened it.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return createPortal(
    <motion.dialog
      ref={dialog}
      className="shop-window"
      aria-labelledby="shop-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="shop-head">
        <h2 className="shop-title" id="shop-title">
          <GiShoppingCart aria-hidden="true" /> Shop
        </h2>
        <span className="shop-balance">
          <FaCoins className="coin-icon" role="img" aria-label="Coins" />
          {amount(currency ?? 0)}
        </span>
        <button
          type="button"
          className="close-button"
          aria-label="Close shop"
          onClick={onClose}
        >
          <IoClose />
        </button>
      </div>

      {gameBanned ? <GameBanNotice /> : <Offers initialTab={initialTab} />}

      {/* The page's own message lies under a modal dialog, so the Shop shows it too. */}
      {notice.errorMessage && (
        <ErrorPopup
          key={notice.timestamp}
          message={notice.errorMessage}
          success={notice.success}
        />
      )}
    </motion.dialog>,
    document.body
  );
};

export default Shop;
