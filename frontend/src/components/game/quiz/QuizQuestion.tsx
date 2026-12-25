import React from "react";
import GameLoading from "../gamelobby/GameLoading";
import Classic from "./Classic";
import CrowdRound from "./CrowdRound";
import Knowledge from "./Knowledge";
import TwentyQRound from "./TwentyQRound";
import type {
  ClassicQuestion,
  GameState,
  KnowledgeQuestion,
  Ruleset
} from "../../../types/lobby";
import { isCrowd } from "../gamelobby/gameRules";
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
  ruleset?: Ruleset;
  ownGuesses?: string[];
}

/** The open question in the screen of its format, or the loading screen until it arrives. */
const QuizQuestion: React.FC<QuizQuestionProps> = ({
  gameType,
  gameState,
  ownOption,
  ruleset,
  ownGuesses,
  ...round
}) => {
  if (!gameState.question) return <GameLoading />;

  const shared = {
    ...round,
    currentQuestion: gameState.currentQuestion,
    playerStates: gameState.playerStates,
    quickDraw: gameState.readingMs !== undefined,
    teamStates: gameState.team
  };

  if (ruleset === "twentyq" && gameState.twentyq) {
    return (
      <TwentyQRound
        {...shared}
        twentyq={gameState.twentyq}
        ownGuesses={ownGuesses}
        answer={(gameState.question as KnowledgeQuestion).correctOption}
      />
    );
  }

  const typed = typeof ownOption === "string" ? ownOption : "";
  if (isCrowd(ruleset)) {
    return (
      <CrowdRound
        {...shared}
        ruleset={ruleset}
        prompt={gameState.question.question}
        reveal={gameState.reveal}
        optionSelected={typed}
      />
    );
  }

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
      optionSelected={typed}
    />
  );
};

export default QuizQuestion;
