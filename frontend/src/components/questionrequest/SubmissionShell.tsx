import React from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { RootState } from "../../redux/store";
import GameBanNotice from "../GameBanNotice";
import "../../styles/questionsubmissionform.css";
import "../../styles/phone-pages.css";

/** The page around a question form: back link, title, and the ban notice in place of the form. */
const SubmissionShell: React.FC<{
  /** What is wrong with the form, shown where a screen reader announces it. */
  problem: string | null;
  children: React.ReactNode;
}> = ({ problem, children }) => {
  const gameBan = useSelector((state: RootState) => state.user.gameBan);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="question-submission-page phone-page phone-card">
        <Link to="/question-request">
          <button className="back-button">Back</button>
        </Link>
        <h2>Submit a Question</h2>
        {gameBan ? (
          <GameBanNotice />
        ) : (
          <>
            <p role="alert" style={{ color: "red" }}>
              {problem}
            </p>
            {children}
          </>
        )}
      </div>
    </motion.div>
  );
};

export default SubmissionShell;
