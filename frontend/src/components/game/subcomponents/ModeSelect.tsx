import React from "react";
import { motion } from "framer-motion";
import "../../../styles/modeselect.css";
import { IoClose } from "react-icons/io5";
import { useBackdropClose } from "../useBackdropClose";
import type { SubMode } from "../gameModes";
import { useHorizontalWheel } from "./useHorizontalWheel";
import { useSubmodeClick } from "./useSubmodeClick";

interface ModeSelectProps {
  mode: string; // 'Solo Mode', 'Multiplayer Mode'
  submodes: SubMode[];
  setActive: (active: boolean) => void;
}

const SubmodeSelect: React.FC<ModeSelectProps> = ({
  mode,
  submodes,
  setActive
}) => {
  const scrollRef = useHorizontalWheel();
  useBackdropClose(
    ".submode-select-container-full",
    ".submode-select-container",
    () => setActive(false)
  );
  const handleSubmodeClick = useSubmodeClick();

  return (
    <>
      <motion.div
        className="submode-select-container-full"
        initial={{ opacity: 0, y: "-20%" }}
        animate={{ opacity: 1, y: "0%", transition: { duration: 0.3 } }}
      >
        <div className="submode-select-container">
          <div className="submode-select-header">
            <h3>{mode}</h3>
            <IoClose
              className="submode-select-close"
              onClick={() => setActive(false)}
            />
          </div>
          <div className="submode-select-content" ref={scrollRef}>
            {submodes.map((submode, index) => (
              <div
                key={index}
                className="submode-select-item"
                onClick={() => handleSubmodeClick(submode.gameType)}
              >
                <h4 className="submode-item-header">{submode.name}</h4>
                <img
                  src={submode.image}
                  alt={`${submode.name} logo`}
                  className="submode-select-image"
                />
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </>
  );
};

export default SubmodeSelect;
