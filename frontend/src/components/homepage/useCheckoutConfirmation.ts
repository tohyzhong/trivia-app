import { useEffect } from "react";
import { useDispatch } from "react-redux";
import type { Dispatch } from "redux";
import { setError } from "../../redux/errorSlice";
import { setCurrency } from "../../redux/lobbySlice";
import { api } from "../../utils/api";
import {
  clearPendingCheckout,
  pendingCheckoutBalance
} from "../../utils/pendingCheckout";

const POLL_ATTEMPTS = 5;
const POLL_DELAY_MS = 1500;

// The balance the server reports, or undefined when it sent none.
const fetchBalance = async (username: string) => {
  const { currency } = await api<{ currency?: number }>(
    `/api/profile/${username}`
  );
  return Number.isFinite(currency) ? currency : undefined;
};

const announceUnconfirmed = (
  dispatch: Dispatch,
  reachedServer: boolean,
  lastFailure?: Error
) =>
  dispatch(
    reachedServer
      ? setError({
          errorMessage:
            "Payment received; your coins may take a minute to appear",
          success: true
        })
      : setError({ errorMessage: lastFailure?.message, success: false })
  );

// The payment provider confirms to the server a moment after the redirect, so the balance is checked a few times.
// An unfinished check leaves the pending record, so a reload can try again until the record expires.
const confirmPurchase = async (
  username: string,
  balanceBefore: number,
  dispatch: Dispatch,
  isCancelled: () => boolean
) => {
  let lastFailure: Error | undefined;
  let reachedServer = false;

  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
    try {
      const currency = await fetchBalance(username);
      if (isCancelled()) return;
      if (currency !== undefined) {
        reachedServer = true;
        dispatch(setCurrency(currency));
      }
      if (currency > balanceBefore) {
        dispatch(
          setError({ errorMessage: "Purchase Successful!", success: true })
        );
        clearPendingCheckout();
        return;
      }
    } catch (error) {
      if (isCancelled()) return;
      lastFailure = error;
    }
    if (attempt < POLL_ATTEMPTS - 1) {
      await new Promise((resolve) => setTimeout(resolve, POLL_DELAY_MS));
      if (isCancelled()) return;
    }
  }

  announceUnconfirmed(dispatch, reachedServer, lastFailure);
};

/** After the shop's success redirect, waits for the bought coins to arrive and says how it went. */
export const useCheckoutConfirmation = (
  shopSuccess: string | null,
  username: string
) => {
  const dispatch = useDispatch();

  useEffect(() => {
    const balanceBefore = pendingCheckoutBalance();
    if (shopSuccess !== "1" || balanceBefore === null || !username) return;

    let cancelled = false;
    confirmPurchase(username, balanceBefore, dispatch, () => cancelled);

    return () => {
      cancelled = true;
    };
  }, [shopSuccess, username, dispatch]);
};
