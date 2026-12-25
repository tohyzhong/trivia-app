import React from "react";
import QuizQuestion from "./QuizQuestion";
import { ReportedQuestion } from "./ReportQuestion";

/** The open question, named to the report button its reveal shows. */
const ReportableQuestion: React.FC<
  React.ComponentProps<typeof QuizQuestion>
> = (props) => (
  <ReportedQuestion question={props.gameState.question}>
    <QuizQuestion {...props} />
  </ReportedQuestion>
);

export default ReportableQuestion;
