import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { FaCoins, FaPlus } from "react-icons/fa";
import { HiOutlineLightBulb } from "react-icons/hi2";
import { MdOutlineTimer } from "react-icons/md";
import { TbMultiplier2X } from "react-icons/tb";
import Shop from "./Shop";
import { setHintRevealed, setPowerups } from "../../../redux/lobbySlice";
import "../../../styles/CurrencyBar.css";
import { useLocation } from "react-router-dom";
import { setError } from "../../../redux/errorSlice";
import { api } from "../../../utils/api";
import { useBusy } from "../../../hooks/useBusy";
import { useIsGuest } from "../../../hooks/useIsGuest";
import { useAskForAccount } from "../../../hooks/useAskForAccount";

const POWERUPS = [
  {
    name: "Hint Boost",
    className: "powerup-hint",
    Icon: HiOutlineLightBulb,
    count: "hintBoosts"
  },
  {
    name: "Add Time",
    className: "powerup-freeze",
    Icon: MdOutlineTimer,
    count: "addTimes"
  },
  {
    name: "Double Points",
    className: "powerup-double",
    Icon: TbMultiplier2X,
    count: "doublePoints"
  }
] as const;

/** A guest has no coins and no power-ups: the shop stays in its place, locked, and says why. */
const LockedShop: React.FC = () => {
  const askForAccount = useAskForAccount();
  const explain = () => askForAccount("Create a free account to use the shop.");

  return (
    <div className="currency-bar-container">
      <div className="bar-container-coins currency-bar locked">
        <div className="icon-value">
          <FaCoins className="coin-icon" />
        </div>
        <button
          type="button"
          className="locked-shop"
          title="Sign up to use the shop"
          aria-label="Sign up to use the shop"
          onClick={explain}
        >
          Sign up
        </button>
      </div>
    </div>
  );
};

const AccountCurrencyBar: React.FC = () => {
  const currency = useSelector((state: RootState) => state.lobby.currency);
  const powerups = useSelector((state: RootState) => state.lobby.powerups);
  const status = useSelector((state: RootState) => state.lobby.status);
  const lobbyId = useSelector((state: RootState) => state.lobby.lobbyId);
  const location = useLocation();
  const dispatch = useDispatch();
  const [showShop, setShowShop] = useState(false);
  const { run } = useBusy();

  const handleUsePowerup = async (
    powerupName: (typeof POWERUPS)[number]["name"]
  ) => {
    const isCorrectPage =
      location.pathname.replace(/\/$/, "") === `/play/${lobbyId}`;
    const isGameActive = status === "in-progress";

    if (!isCorrectPage || !isGameActive) {
      dispatch(
        setError({
          errorMessage: "You can only use powerups during an active game.",
          success: false
        })
      );
      return;
    }

    await run(async () => {
      try {
        const data = await api<{
          message: string;
          powerups: Parameters<typeof setPowerups>[0];
          hintBoost?: number[];
        }>(`/api/lobby/use-powerup/${lobbyId}`, {
          method: "POST",
          body: { powerupName }
        });
        dispatch(setError({ errorMessage: data.message, success: true }));
        dispatch(setPowerups(data.powerups));
        if (powerupName === "Hint Boost") {
          dispatch(setHintRevealed(data.hintBoost));
        }
      } catch (error) {
        dispatch(setError({ errorMessage: error.message, success: false }));
      }
    });
  };

  return (
    <div className="currency-bar-container">
      <div className="bar-container-coins currency-bar">
        <div className="icon-value">
          <FaCoins className="coin-icon" />
          <span className="currency-value">{currency}</span>
          <span className="currency-word">coins</span>
        </div>
        <button
          type="button"
          className="plus-button currency-value"
          aria-label="Open coin shop"
          onClick={() => setShowShop(true)}
        >
          <FaPlus size={12} aria-hidden="true" />
        </button>
      </div>

      {POWERUPS.map(({ name, className, Icon, count }) => (
        <button
          type="button"
          key={name}
          className={`bar-container ${className}`}
          title={name}
          aria-label={`${name}, ${powerups[count]} left`}
          onClick={() => handleUsePowerup(name)}
        >
          <data className="icon-value" value={powerups[count]}>
            <Icon style={{ fontSize: "20px" }} />
            <span>{powerups[count]}</span>
          </data>
        </button>
      ))}

      {showShop && <Shop onClose={() => setShowShop(false)} />}
    </div>
  );
};

const CurrencyBar: React.FC = () =>
  useIsGuest() ? <LockedShop /> : <AccountCurrencyBar />;

export default CurrencyBar;
