import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { setCurrency, setPowerups } from "../../../redux/lobbySlice";
import { setError } from "../../../redux/errorSlice";
import { api, ApiError, failureOf } from "../../../utils/api";
import { useBusy } from "../../../hooks/useBusy";
import { markCheckoutStarted } from "../../../utils/pendingCheckout";
import type { powerups, topups } from "./shopItems";

/** The shop's requests; `run` and `busy` cover all of them, so one in flight blocks every other. */
export function useShopActions() {
  const dispatch = useDispatch();
  const currency = useSelector((state: RootState) => state.lobby.currency);
  const { busy: requesting, run } = useBusy();
  // Once sent to checkout the page is leaving: a second click must not open a second session.
  const [leaving, setLeaving] = useState(false);
  const busy = requesting || leaving;
  const guarded = async (action: () => Promise<void>) => {
    if (!leaving) await run(action);
  };
  const handleTopUp = (item: (typeof topups)[number]) =>
    guarded(async () => {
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
            errorMessage: failureOf(err, "Error creating checkout session."),
            success: false
          })
        );
      }
    });

  /** `resync` reads the server's balance again after a purchase that did not come back. */
  const handlePurchase = (
    item: (typeof powerups)[number],
    resync: () => Promise<void>
  ) =>
    guarded(async () => {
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
            errorMessage: failureOf(error, "Error purchasing powerup."),
            success: false
          })
        );
        // It may have gone through, or the balance on screen may be why it did not.
        await resync();
      }
    });

  return { busy, run: guarded, handleTopUp, handlePurchase };
}
