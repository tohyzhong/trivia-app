import { vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import {
  failure,
  json,
  queueOf,
  renderWithProviders
} from "./adminDashboardHarness";

const signal = (format, key, question, evidence) => ({
  key,
  type: key.split(":")[0],
  format,
  question: { ...question, type: format },
  evidence: { topAnswers: [], reports: 0, ...evidence }
});

const dogeQuestion = {
  _id: "c1",
  question: "Which animal is the face of the Doge meme?",
  options: ["Dog", "Cat", "Fox", "Owl"],
  correctOption: 1,
  explanation: "A shiba.",
  category: "General",
  difficulty: 4
};
export const relabel = signal("classic", "difficulty:1", dogeQuestion, {
  answered: 212,
  correctRate: 200 / 212,
  label: 4,
  suggested: 1,
  rank: 3,
  of: 80
});

export const wrongKey = signal(
  "classic",
  "answer-key",
  {
    ...dogeQuestion,
    _id: "c2",
    question: "Which game is Press F from?",
    correctOption: 2
  },
  {
    answered: 96,
    correctRate: 11 / 96,
    picks: { 1: 20, 2: 11, 3: 7, 4: 58 },
    reports: 5
  }
);

const knowledge = (id, answer) => ({
  _id: id,
  question: `/api/pictures/${id}`,
  correctOption: answer,
  difficulty: 3
});

export const spelling = signal(
  "knowledge",
  "alias:gigachd",
  knowledge("k1", "Gigachad"),
  {
    answered: 64,
    correctRate: 26 / 64,
    topAnswers: [{ sample: "Gigachd", count: 7, nearMiss: true }]
  }
);

// Its own tally row is not among the five the server sends.
export const takenSpelling = signal(
  "knowledge",
  "alias:pepe",
  knowledge("k2", "Pepe the Frog"),
  { answered: 58, correctRate: 27 / 58, knownName: true }
);

export const wrongName = signal(
  "knowledge",
  "answer-key",
  knowledge("k3", "Gigachad"),
  {
    answered: 120,
    correctRate: 9 / 120,
    topAnswers: [
      { sample: "gigachd", count: 60, nearMiss: true },
      { sample: "Chad", count: 52, nearMiss: false }
    ]
  }
);

// An id starts with the second it was made in: this one on 12 March 2025.
const addedId = Math.floor(Date.UTC(2025, 2, 12) / 1000)
  .toString(16)
  .padEnd(24, "0");
export const unplayed = signal(
  "classic",
  "unplayed",
  { ...dogeQuestion, _id: addedId, question: "Grumpy Cat's real name?" },
  { answered: 0, correctRate: null }
);

export const page = (signals = [], hasMore = false) => ({ signals, hasMore });

export const paramsOf = ([url]) =>
  Object.fromEntries(new URL(url).searchParams);
export const signalCalls = () =>
  global.fetch.mock.calls.filter(([url]) => url.includes("/corpus/signals"));
export const posts = () =>
  global.fetch.mock.calls
    .filter(([, options]) => options?.method === "POST")
    .map(([url, { body }]) => [url.split("/corpus/")[1], JSON.parse(body)]);
export const toast = () => store.getState().error.errorMessage;

/**
 * The server behind the signals tab. `lists` gives the reply of one `type format page`, and
 * `onPost` the reply of an Apply or a Dismiss; both can be changed while a test runs.
 */
export const serve = (lists = {}) => {
  store.dispatch(clearError());
  const server = { lists, onPost: () => json({ message: "Applied." }) };
  global.fetch = vi.fn(async (url, options) => {
    if (options?.method === "POST") return server.onPost(url);
    if (!url.includes("/corpus/signals")) return queueOf([]);
    const { type, format, page: at } = paramsOf([url]);
    const reply = server.lists[`${type} ${format} ${at}`] ?? page();
    return typeof reply === "function" ? reply() : json(reply);
  });
  return server;
};

export const refuse = (message, status) => () => failure(message, status);

export const openSignals = () => {
  renderWithProviders();
  fireEvent.click(screen.getByRole("tab", { name: "Play signals" }));
};

export const section = (name) => within(screen.getByRole("region", { name }));

export const rowOf = async (name, text) =>
  within((await section(name).findByText(text)).closest("tr"));
