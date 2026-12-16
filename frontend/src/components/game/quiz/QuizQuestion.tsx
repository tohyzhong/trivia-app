import React from "react";
import GameLoading from "../gamelobby/GameLoading";
import Classic from "./Classic";
import Knowledge from "./Knowledge";
import type {
  ClassicQuestion,
  GameState,
  KnowledgeQuestion
} from "../../../types/lobby";
import type { RoundProps } from "./roundProps";

interface QuizQuestionProps extends Pick<
  RoundProps,
  | "lobbyId"
  | "totalQuestions"
  | "onOwnSelection"
  | "inputsDisabled"
  | "answerRevealed"
  | "profilePictures"
  | "renderActions"
> {
  gameType: string;
  gameState: GameState;
  ownOption: number | string | null;
}

/** The open question in the screen of its format, or the loading screen until it arrives. */
const QuizQuestion: React.FC<QuizQuestionProps> = ({
  gameType,
  gameState,
  ownOption,
  ...round
}) => {
  if (!gameState.question) return <GameLoading />;

  const shared = {
    ...round,
    currentQuestion: gameState.currentQuestion,
    playerStates: gameState.playerStates,
    teamStates: gameState.team
  };

  return gameType.includes("classic") ? (
    <Classic
      {...shared}
      classicQuestion={gameState.question as ClassicQuestion}
      optionSelected={typeof ownOption === "number" ? ownOption : 0}
    />
  ) : (
    <Knowledge
      {...shared}
      knowledgeQuestion={gameState.question as KnowledgeQuestion}
      optionSelected={typeof ownOption === "string" ? ownOption : ""}
    />
  );
};

export default QuizQuestion;
