/** A classic question as the bank stores it. */
export const classicDoc = (extra = {}) => ({
  question: "What is 1 + 1?",
  options: ["1", "2", "3", "4"],
  correctOption: 2,
  explanation: "Because.",
  category: "Math",
  difficulty: 2,
  approved: false,
  ...extra
});
