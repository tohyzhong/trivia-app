import React, { useState } from "react";
import { FaCoins } from "react-icons/fa";
import { GiShoppingCart } from "react-icons/gi";
import "../../../styles/Shop.css";
import { IoClose } from "react-icons/io5";
import { HiOutlineLightBulb } from "react-icons/hi2";
import { MdOutlineTimer } from "react-icons/md";
import { TbMultiplier2X } from "react-icons/tb";
import { setCurrency, setPowerups } from "../../../redux/lobbySlice";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { setError } from "../../../redux/errorSlice";
import { motion } from "framer-motion";
import { api, ApiError } from "../../../utils/api";
import { useBusy } from "../../../hooks/useBusy";
import { markCheckoutStarted } from "../../../utils/pendingCheckout";
import GameBanNotice from "../../GameBanNotice";

const Shop = ({ onClose }: { onClose: () => void }) => {
  const dispatch = useDispatch();
  const currency = useSelector((state: RootState) => state.lobby.currency);
  const gameBanned = useSelector((state: RootState) => state.user.gameBan);
  const { busy: requesting, run } = useBusy();
  // Once sent to checkout the page is leaving: a second click must not open a second session.
  const [leaving, setLeaving] = useState(false);
  const busy = requesting || leaving;
  const topups = [
    { amount: 100, price: "S$1.49" },
    { amount: 500, price: "S$4.99" },
    { amount: 1000, price: "S$7.99" }
  ];

  const powerups = [
    {
      name: "Hint Boost",
      description: (
        <>
          Classic: Eliminates 2 wrong answers
          <br /> Knowledge: Provides the first 2 letters
        </>
      ),
      cost: 40,
      image: <HiOutlineLightBulb />
    },
    {
      name: "Add Time",
      description: "Adds 5 seconds for the entire lobby",
      cost: 40,
      image: <MdOutlineTimer />
    },
    {
      name: "Double Points",
      description: (
        <>
          Doubles the score for 1 question
          <br /> (Does not stack)
        </>
      ),
      cost: 40,
      image: <TbMultiplier2X />
    }
  ];

  const handleTopUp = (item: (typeof topups)[number]) =>
    run(async () => {
      try {
        const data = await api<{ url?: string }>(
          "/api/shop/create-checkout-session",
          {
            method: "POST",
            body: { amount: item.amount },
            fallback: "Failed to start checkout."
          }
        );
        if (!data.url) throw new ApiError(200, "Failed to start checkout.");

        // Same tab: a window opened after an await is blocked on some browsers, and the return page needs the old balance.
        markCheckoutStarted(currency);
        setLeaving(true);
        window.location.assign(data.url);
      } catch (err) {
        dispatch(
          setError({
            errorMessage:
              err instanceof ApiError
                ? err.message
                : "Error creating checkout session.",
            success: false
          })
        );
      }
    });

  const handlePurchase = (item: (typeof powerups)[number]) =>
    run(async () => {
      try {
        const data = await api<{
          currency: number;
          powerups: Parameters<typeof setPowerups>[0];
        }>("/api/shop/buy-powerup", {
          method: "POST",
          body: { powerupName: item.name },
          fallback: "Purchase failed."
        });

        dispatch(setCurrency(data.currency));
        dispatch(setPowerups(data.powerups));
        dispatch(
          setError({
            errorMessage: `${item.name} purchased successfully!`,
            success: true
          })
        );
      } catch (error) {
        dispatch(
          setError({
            errorMessage:
              error instanceof ApiError
                ? error.message
                : "Error purchasing powerup.",
            success: false
          })
        );
      }
    });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="shop-overlay">
        <div className="shop-window">
          <IoClose className="close-button" onClick={onClose} />

          <h2 className="shop-title">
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
      </div>
    </motion.div>
  );
};

export default Shop;
