import React, { useEffect } from "react";
import { motion } from "framer-motion";
import ReactMarkdown, { type Components } from "react-markdown";
import { IoClose } from "react-icons/io5";

interface ExplanationProps {
  setActive: (active: boolean) => void;
  explanation: string; // in markdown
}

const WEB_ADDRESS = /^https?:\/\//i;

// Explanations are partly player text, so only a web address becomes a link. It opens in its own
// tab, so following it never replaces the match page.
const markdownParts: Components = {
  a: ({ href = "", title, children }) =>
    WEB_ADDRESS.test(href) ? (
      <a href={href} title={title} target="_blank" rel="noopener noreferrer">
        {children}
        <span className="visually-hidden"> (opens in a new tab)</span>
      </a>
    ) : (
      <>{children}</>
    )
};

const Explanation: React.FC<ExplanationProps> = ({
  explanation,
  setActive
}) => {
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.closest(".explanation-popup-full") &&
        !target.closest(".explanation-popup")
      ) {
        setActive(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [setActive]);

  return (
    <motion.div
      className="explanation-popup-full"
      initial={{ opacity: 0, y: "-20%" }}
      animate={{ opacity: 1, y: "0%", transition: { duration: 0.3 } }}
    >
      <div className="explanation-popup">
        <button
          className="explanation-popup-close"
          aria-label="Close explanation"
          onClick={() => setActive(false)}
        >
          <IoClose />
        </button>
        <ReactMarkdown components={markdownParts}>{explanation}</ReactMarkdown>
      </div>
    </motion.div>
  );
};

export default Explanation;
