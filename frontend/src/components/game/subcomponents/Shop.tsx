import React, { useId } from "react";
import { createPortal } from "react-dom";
import { FaCoins } from "react-icons/fa";
import { GiShoppingCart } from "react-icons/gi";
import "../../../styles/Shop.css";
import { IoClose } from "react-icons/io5";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { motion } from "framer-motion";
import GameBanNotice from "../../GameBanNotice";
import { useDialogClose } from "../../../hooks/useDialogClose";
import { powerups, topups } from "./shopItems";
import { useShopActions } from "./useShopActions";

const Shop = ({ onClose }: { onClose: () => void }) => {
  const gameBanned = useSelector((state: RootState) => state.user.gameBan);
  const { busy, handleTopUp, handlePurchase } = useShopActions();
  const dialogRef = useDialogClose<HTMLDivElement>(onClose);
  const titleId = useId();

  // At the end of the body, and fading as the layer itself: inside a page that is still fading in,
  // or inside a faded wrapper of its own, no z-index would lift the Shop above the navigation.
  return createPortal(
    <motion.div
      className="shop-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="shop-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <button
          className="close-button"
          aria-label="Close shop"
          onClick={onClose}
        >
          <IoClose />
        </button>

        <h2 id={titleId} className="shop-title">
          <GiShoppingCart /> Currency Shop
        </h2>

        {gameBanned ? (
          <GameBanNotice />
        ) : (
          <>
            <div className="section">
              <h3 className="section-title">Top Up</h3>
              {topups.map((item) => (
                <button
                  key={item.amount}
                  className="shop-item topup"
                  disabled={busy}
                  onClick={() => handleTopUp(item)}
                >
                  <span className="topup-amount">
                    {item.amount} <FaCoins className="coin-icon" />
                  </span>
                  <span className="topup-price bold">{item.price}</span>
                </button>
              ))}
            </div>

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
                    className="powerup-button"
                    disabled={busy}
                    onClick={() => handlePurchase(item)}
                  >
                    {item.cost} <FaCoins className="coin-icon" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </motion.div>,
    document.body
  );
};

export default Shop;
