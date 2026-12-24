import SoloModeLogo from "../../assets/solo_mode.png";
import MultiplayerModeLogo from "../../assets/multiplayer_mode.png";
import LeaderboardLogo from "../../assets/leaderboard_logo.png";
import ClassicLogo from "../../assets/classic.png";
import KnowledgeLogo from "../../assets/knowledge.png";
import CoopClassicLogo from "../../assets/coop_classic.png";
import CoopKnowledgeLogo from "../../assets/coop_knowledge.png";
import VersusClassicLogo from "../../assets/versus_classic.png";
import VersusKnowledgeLogo from "../../assets/versus_knowledge.png";
import BrowseLogo from "../../assets/browse.png";
import {
  FAST_ANSWER_SECONDS,
  MAX_ANSWER_POINTS,
  MIN_ANSWER_POINTS
} from "./gamelobby/gameRules";

// One line on both mode cards: the speed score holds in every mode.
const SCORING_RULE = `Full ${MAX_ANSWER_POINTS} points within ${FAST_ANSWER_SECONDS} seconds, at least ${MIN_ANSWER_POINTS} if right.`;

export interface SubMode {
  name: string;
  gameType: string;
  description: string;
  image: string;
}

export const modes = [
  {
    name: "Solo Mode",
    description: "Play alone and test your meme knowledge!",
    logo: SoloModeLogo,
    buttonText: "Play Solo!",
    rule: SCORING_RULE
  },
  {
    name: "Multiplayer Mode",
    description: "Compete with friends or players worldwide!",
    logo: MultiplayerModeLogo,
    buttonText: "Play Multiplayer!",
    rule: SCORING_RULE
  },
  {
    name: "Leaderboard",
    description: "Check out the top memers and their scores!",
    logo: LeaderboardLogo,
    buttonText: "Leaderboard"
  }
];

export const soloSubmodes: SubMode[] = [
  {
    name: "Classic",
    gameType: "solo-classic",
    description:
      "Answer multiple-choice questions about memes in a timed format.",
    image: ClassicLogo
  },
  {
    name: "Knowledge",
    gameType: "solo-knowledge",
    description: "Test your knowledge with open-ended questions.",
    image: KnowledgeLogo
  },
  {
    name: "Coming Soon...",
    gameType: "Coming Soon...",
    description: "",
    image: SoloModeLogo
  }
];

export const multiplayerSubmodes: SubMode[] = [
  {
    name: "Co-op - Classic",
    gameType: "coop-classic",
    description:
      "Team up with your buddies in a quiz with multiple-choice questions about memes in a timed format.",
    image: CoopClassicLogo
  },
  {
    name: "Co-op - Knowledge",
    gameType: "coop-knowledge",
    description:
      "Team up with your buddies in an open-ended test of meme knowledge",
    image: CoopKnowledgeLogo
  },
  {
    name: "Versus - Classic",
    gameType: "versus-classic",
    description:
      "Compete against your friends in a quiz with multiple-choice questions about memes in a timed format.",
    image: VersusClassicLogo
  },
  {
    name: "Versus - Knowledge",
    gameType: "versus-knowledge",
    description:
      "Compete against your friends and test your knowledge with open-ended questions.",
    image: VersusKnowledgeLogo
  },
  {
    name: "Browse Lobbies",
    gameType: "Browse",
    description:
      "Look for public multiplayer lobbies to join and make new friends!",
    image: BrowseLogo
  },
  {
    name: "Coming Soon...",
    gameType: "Coming Soon...",
    description: "",
    image: MultiplayerModeLogo
  }
];
