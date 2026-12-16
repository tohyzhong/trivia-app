import React from "react";
import { HiOutlineLightBulb } from "react-icons/hi2";
import { MdOutlineTimer } from "react-icons/md";
import { TbMultiplier2X } from "react-icons/tb";

export const topups = [
  { amount: 100, price: "S$1.49" },
  { amount: 500, price: "S$4.99" },
  { amount: 1000, price: "S$7.99" }
];

export const powerups = [
  {
    name: "Hint Boost",
    description: (
      <>
        Classic: Eliminates 2 wrong answers
        <br /> Knowledge: Provides the first 2 letters
      </>
    ),
    cost: 40,
    image: <HiOutlineLightBulb />
  },
  {
    name: "Add Time",
    description: "Adds 5 seconds for the entire lobby",
    cost: 40,
    image: <MdOutlineTimer />
  },
  {
    name: "Double Points",
    description: (
      <>
        Doubles the score for 1 question
        <br /> (Does not stack)
      </>
    ),
    cost: 40,
    image: <TbMultiplier2X />
  }
];
