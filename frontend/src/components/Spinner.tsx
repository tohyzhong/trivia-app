import React from "react";
import { motion } from "framer-motion";
import { AiOutlineLoading3Quarters } from "react-icons/ai";

/** The turning icon shown inside a button while its request is sent. */
const Spinner: React.FC = () => (
  <>
    &nbsp;
    <motion.div
      className="loading-icon-container"
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
    >
      <AiOutlineLoading3Quarters
        className="loading-icon"
        style={{
          fontSize: "1.2rem",
          marginLeft: "5px",
          marginRight: "5px"
        }}
      />
    </motion.div>
  </>
);

export default Spinner;
