import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { IoIosInformationCircle } from "react-icons/io";
import { RxCross2 } from "react-icons/rx";
import "../../../styles/errorpopup.css";
import { clearError } from "../../../redux/errorSlice";
import { useDispatch } from "react-redux";

interface Props {
  message: string;
  success?: boolean;
}

// Long enough to read a sentence, and for a screen reader to finish it.
const DISMISS_AFTER_MS = 5000;

const ErrorPopup: React.FC<Props> = ({ message, success = false }) => {
  const dispatch = useDispatch();
  // Someone reading it (pointer over it, focus in it) must not lose it.
  const [held, setHeld] = useState(false);
  // Where the keyboard was before the message opened.
  const before = useRef<Element | null>(null);
  useEffect(() => {
    before.current = document.activeElement;
  }, []);

  useEffect(() => {
    if (!message || held) return;
    const timer = setTimeout(() => {
      dispatch(clearError());
    }, DISMISS_AFTER_MS);
    return () => clearTimeout(timer);
  }, [message, held, dispatch]);

  const close = () => {
    // The Close button is about to go away: keyboard focus must not fall to the page body.
    if (before.current instanceof HTMLElement) before.current.focus();
    dispatch(clearError());
  };

  if (!message) return null;

  return (
    <motion.div
      role="alert"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={`invalid-token ${success ? "success" : ""}`}
      initial={{ opacity: 0, y: "-20%", x: "-50%" }}
      animate={{
        opacity: 1,
        y: "0%",
        x: "-50%",
        transition: { duration: 0.3 }
      }}
    >
      <IoIosInformationCircle className="information-icon" aria-hidden="true" />
      <p>{message}</p>
      <button
        type="button"
        className="close-icon"
        aria-label="Close"
        onClick={close}
      >
        <RxCross2 aria-hidden="true" />
      </button>
    </motion.div>
  );
};

export default ErrorPopup;
