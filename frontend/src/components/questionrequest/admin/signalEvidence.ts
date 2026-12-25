import { normalizeAnswer } from "../../../utils/normalizeAnswer";
import type { Signal, SignalType } from "./useCorpusSignals";

/**
 * One fact behind a signal. A wide screen reads `before`, `value` and `after` as one line; a narrow
 * one shows `label` and `value` as a pair.
 */
export interface EvidenceLine {
  label: string;
  before?: string;
  value: string;
  after?: string;
}

// Days are counted in UTC.
const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC"
});

// A stored id starts with the second it was made in.
const addedOn = (id: string) => parseInt(id.slice(0, 8), 16) * 1000;

const difficultyLines = ({ evidence }: Signal): EvidenceLine[] => [
  {
    label: "Difficulty",
    before: "Difficulty ",
    value: `${evidence.label}, suggested ${evidence.suggested}`
  },
  {
    label: "Rank",
    before: "Rank ",
    value: `${evidence.rank} of ${evidence.of}`
  }
];

/**
 * The spelling is what Apply would store, taken from the key. The count is of times typed, and is
 * known only when the spelling's row is among the answers the server sends.
 */
function aliasLines({ key, evidence }: Signal): EvidenceLine[] {
  const spelling = key.slice("alias:".length);
  const typed = evidence.topAnswers.find(
    ({ sample }) => normalizeAnswer(sample) === spelling
  );
  const lines: EvidenceLine[] = [
    {
      label: "Typed",
      value: `“${spelling}”${typed ? ` typed ${typed.count} times` : ""}`
    },
    { label: "Match", value: "Near miss", after: " of the answer" }
  ];
  if (evidence.knownName)
    lines.push({
      label: "Blocked",
      value: "⚠ Another question's answer",
      after: ", so it cannot be applied"
    });
  return lines;
}

function classicKeyLines(signal: Signal): EvidenceLine[] {
  const picks = signal.evidence.picks ?? {};
  const keyed = String(signal.question.correctOption);
  const [most] = ["1", "2", "3", "4"]
    .filter((option) => option !== keyed)
    .sort((a, b) => (picks[b] ?? 0) - (picks[a] ?? 0));
  const line = (option: string) =>
    `option ${option} (${picks[option] ?? 0} picks)`;
  return [
    { label: "Stored answer", before: "Stored answer: ", value: line(keyed) },
    { label: "Most picked", before: "Most picked: ", value: line(most) }
  ];
}

function knowledgeKeyLines({ question, evidence }: Signal): EvidenceLine[] {
  const correct = Math.round((evidence.correctRate ?? 0) * evidence.answered);
  // The rows come most typed first; a near miss is a spelling, not another answer.
  const most = evidence.topAnswers.find(({ nearMiss }) => !nearMiss);
  return [
    {
      label: "Stored answer",
      before: "Stored: ",
      value: `${question.correctOption} (${correct} correct)`
    },
    {
      label: "Most typed",
      before: "Typed most: ",
      value: most
        ? `“${most.sample}” (${most.count} times)`
        : "not in the top answers"
    }
  ];
}

const unplayedLines = ({ question, evidence }: Signal): EvidenceLine[] => [
  {
    label: "Last shown",
    before: "Last shown ",
    value: evidence.lastShownAt
      ? DAY.format(new Date(evidence.lastShownAt))
      : "never"
  },
  {
    label: "Added",
    before: "Added ",
    value: DAY.format(addedOn(question._id))
  }
];

const LINES: Record<SignalType, (signal: Signal) => EvidenceLine[]> = {
  difficulty: difficultyLines,
  alias: aliasLines,
  "answer-key": (signal) =>
    signal.format === "classic"
      ? classicKeyLines(signal)
      : knowledgeKeyLines(signal),
  unplayed: unplayedLines
};

export const evidenceLines = (signal: Signal) => LINES[signal.type](signal);
