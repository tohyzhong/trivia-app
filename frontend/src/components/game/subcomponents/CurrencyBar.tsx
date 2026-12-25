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
  const dispatch = useDispatch();
  const explain = () =>
    dispatch(
      setError({
        errorMessage: "Create a free account to use the shop.",
        success: false
      })
    );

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

interface PowerupButtonProps {
  powerup: (typeof POWERUPS)[number];
  left: number;
  /** Why it cannot be used now; undefined where it can. */
  reason: string | undefined;
  onUse: (name: (typeof POWERUPS)[number]["name"]) => void;
}

const PowerupButton: React.FC<PowerupButtonProps> = ({
  powerup: { name, className, Icon },
  left,
  reason,
  onUse
}) => (
  <button
    type="button"
    className={`bar-container ${className}`}
    title={reason ?? name}
    aria-label={`${name}, ${left} left${reason ? `. ${reason}` : ""}`}
    disabled={reason !== undefined}
    onClick={() => onUse(name)}
  >
    <data className="icon-value" value={left}>
      <Icon style={{ fontSize: "20px" }} />
      <span>{left}</span>
    </data>
  </button>
);

interface CurrencyBarProps {
  /** Why a power-up cannot be used now; undefined where it can. */
  refusal?: (name: string) => string | undefined;
}

const AccountCurrencyBar: React.FC<CurrencyBarProps> = ({ refusal }) => {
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
        </div>
        <button
          className="plus-button currency-value"
          onClick={() => setShowShop(true)}
        >
          Shop
          <FaPlus size={12} />
        </button>
      </div>

      {POWERUPS.map((powerup) => (
        <PowerupButton
          key={powerup.name}
          powerup={powerup}
          left={powerups[powerup.count]}
          reason={refusal?.(powerup.name)}
          onUse={handleUsePowerup}
        />
      ))}

      {showShop && <Shop onClose={() => setShowShop(false)} />}
    </div>
  );
};

const CurrencyBar: React.FC<CurrencyBarProps> = (props) =>
  useIsGuest() ? <LockedShop /> : <AccountCurrencyBar {...props} />;

export default CurrencyBar;
