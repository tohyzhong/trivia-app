import React, { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import "../../styles/homepage.css";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { setError } from "../../redux/errorSlice";
import { motion } from "framer-motion";
import type { Dispatch } from "redux";
import { api } from "../../utils/api";
import { setCurrency } from "../../redux/lobbySlice";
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

const HomePage: React.FC = () => {
  const user = useSelector((state: RootState) => state.user);
  const location = useLocation();
  const dispatch = useDispatch();
  const params = new URLSearchParams(location.search);
  const shopSuccess = params.get("shopSuccess");

  useEffect(() => {
    const balanceBefore = pendingCheckoutBalance();
    if (shopSuccess !== "1" || balanceBefore === null || !user.username) return;

    let cancelled = false;
    confirmPurchase(user.username, balanceBefore, dispatch, () => cancelled);

    return () => {
      cancelled = true;
    };
  }, [shopSuccess, user.username]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="home-container">
        <header>
          <h1>The Rizz Quiz</h1>
          <p>Welcome to The Rizz Quiz!</p>
          <p>
            The ultimate trivia game that lets you test your knowledge of meme
            culture. Whether you want to play solo, compete with friends, or
            team up for co-op challenges, there&apos;s something for everyone.
          </p>
          <p>
            Track your stats, earn rewards, and climb the leaderboard.
            Let&apos;s see who&apos;s the ultimate meme master!
          </p>
        </header>
        <main>
          <section className="game-modes">
            <h2>Game Modes</h2>
            <div className="modes">
              <div className="mode">
                <h3>Solo Mode</h3>
                <p>Play alone and test your meme knowledge!</p>
                <Link to="/play" className="button">
                  Play Now
                </Link>
              </div>
              <div className="mode">
                <h3>Co-op Mode</h3>
                <p>Team up with friends for a fun co-op experience.</p>
                <Link to="/play" className="button">
                  Play Now
                </Link>
              </div>
              <div className="mode">
                <h3>Versus Mode</h3>
                <p>Compete head-to-head against other players!</p>
                <Link to="/play" className="button">
                  Play Now
                </Link>
              </div>
            </div>
          </section>

          {!user.isAuthenticated && (
            <section className="progress">
              <h2>Calling All Rizzlers!</h2>
              <p>
                Unlock your inner meme lord! Only legends with accounts can play
                and flex their trivia skills.
              </p>
              <p>Sign up or log in to join the Rizzolution!</p>
              <Link to="/auth/signup" className="get-started-button">
                Get Started
              </Link>
            </section>
          )}
        </main>
        <footer>
          <p>&copy; 2025 The Rizz Quiz</p>
        </footer>
      </div>
    </motion.div>
  );
};

export default HomePage;
