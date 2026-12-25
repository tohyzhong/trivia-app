import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import { useBusy } from "../../../hooks/useBusy";
import { api, failureOf } from "../../../utils/api";
import { normalizeAnswer } from "../../../utils/normalizeAnswer";
import type { CrowdTier } from "../../../types/lobby";

export const PATH = "/api/prompts";
const SEARCH_PAUSE_MS = 200;

export interface Answer {
  _id: string;
  name: string;
  aliases: string[];
  tier: CrowdTier;
}

export interface Prompt {
  _id: string;
  question: string;
  answers: Answer[];
  approved: boolean;
  /** The prompt's write stamp: a save or delete must name the one it read. */
  version: number;
}

/** An answer as the form holds it: the aliases as one line, and no `_id` before it is saved. */
export interface DraftAnswer {
  key: string;
  _id?: string;
  name: string;
  aliases: string;
  tier: CrowdTier;
}

export interface Draft {
  _id?: string;
  question: string;
  answers: DraftAnswer[];
  approved: boolean;
  version?: number;
}

export interface PromptPage {
  prompts: (Prompt & { answerCount: number })[];
  page: number;
  pages: number;
}

export interface Suggestion {
  norm: string;
  sample: string;
  count: number;
}

let added = 0;
export const blankAnswer = (): DraftAnswer => ({
  key: `new-${++added}`,
  name: "",
  aliases: "",
  tier: "common"
});

export const blankPrompt = (): Draft => ({
  question: "",
  answers: [blankAnswer(), blankAnswer(), blankAnswer()],
  approved: true
});

export const draftAnswer = ({ aliases, ...answer }: Answer): DraftAnswer => ({
  ...answer,
  key: answer._id,
  aliases: aliases.join(", ")
});

export const draftOf = ({
  _id,
  question,
  answers,
  approved,
  version
}: Prompt): Draft => ({
  _id,
  question,
  approved,
  version,
  answers: answers.map(draftAnswer)
});

// A new prompt is always approved, so only a saved one sends the flag and its version stamp.
export const bodyOf = ({
  _id,
  question,
  answers,
  approved,
  version
}: Draft) => ({
  question,
  answers: answers.map(({ _id: id, name, aliases, tier }) => ({
    ...(id && { _id: id }),
    name,
    aliases: aliases
      .split(",")
      .map((alias) => alias.trim())
      .filter(Boolean),
    tier
  })),
  ...(_id && { approved, version })
});

/** What one name or alias is called when two answers are told apart. */
const keyOf = (text: string) => {
  const words = normalizeAnswer(text);
  return words === "" ? text.trim() : words.replaceAll(" ", "");
};

/** Why the server would refuse this draft, or null when it would take it. */
export const draftProblem = ({ question, answers }: Draft): string | null => {
  if (question.trim() === "") return "The prompt needs a question.";
  if (answers.length < 3 || answers.length > 40) {
    return "A prompt has 3 to 40 answers.";
  }
  const taken = new Set<string>();
  for (const { name, aliases } of answers) {
    const texts = [
      name.trim(),
      ...aliases
        .split(",")
        .map((alias) => alias.trim())
        .filter(Boolean)
    ];
    if (texts[0] === "") return "Every answer needs a name.";
    if (aliases.split(",").filter((alias) => alias.trim()).length > 5) {
      return "An answer takes at most 5 aliases.";
    }
    // An answer may repeat itself; two answers may not share what they are called.
    const keys = texts.map(keyOf);
    if (keys.some((key) => taken.has(key))) {
      return "Two answers cannot share a name or alias.";
    }
    keys.forEach((key) => taken.add(key));
  }
  return null;
};

/** What `path` answers (null asks nothing), asked again on `reload`. Only the latest request may change the screen. */
export function useLoaded<T>(path: string | null, fallback: string) {
  const [state, setState] = useState<{
    path?: string;
    data?: T;
    error?: string;
  }>({});
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (!path) return;
    let stale = false;
    api<T>(path, { fallback }).then(
      (data) => !stale && setState({ path, data }),
      (error) =>
        !stale &&
        setState((now) => ({
          ...now,
          path,
          error: failureOf(error, fallback)
        }))
    );
    return () => {
      stale = true;
    };
  }, [path, fallback, reloads]);

  return {
    data: state.data,
    error: state.error,
    loading: path !== null && state.path !== path,
    reload: () => setReloads((count) => count + 1)
  };
}

/** One page of the prompts found by the searched text, asked for once the typing pauses. */
export function usePromptList() {
  const [text, setText] = useState("");
  const [{ q, page }, setSearch] = useState({ q: "", page: 1 });

  useEffect(() => {
    if (text === q) return;
    const timer = setTimeout(
      () => setSearch({ q: text, page: 1 }),
      SEARCH_PAUSE_MS
    );
    return () => clearTimeout(timer);
  }, [text, q]);

  const load = useLoaded<PromptPage>(
    `${PATH}?page=${page}&q=${encodeURIComponent(q)}`,
    "Failed to load the prompts."
  );
  // A delete can empty the last page: the list turns back to the new last one. Adjusted while
  // rendering, and only while the emptied page is still the one asked for.
  const { data } = load;
  if (data && data.page > data.pages && page > data.pages) {
    setSearch({ q, page: data.pages });
  }

  return {
    ...load,
    text,
    search: setText,
    turnTo: (next: number) => setSearch({ q, page: next })
  };
}

/** A message in the corner of the screen. */
export function useToast() {
  const dispatch = useDispatch();
  return (errorMessage: string, success = false) =>
    dispatch(setError({ errorMessage, success }));
}

interface Open {
  draft: Draft | null;
  /** The draft as it was opened or last saved. */
  saved: Draft | null;
  /** Counts the prompts opened, so the form of one is not the form of the next. */
  opened: number;
}

/** The prompt in the form, against what it held when it was opened or last saved. */
function useOpenPrompt() {
  const [state, setState] = useState<Open>({
    draft: null,
    saved: null,
    opened: 0
  });
  const { draft, saved } = state;

  return {
    ...state,
    dirty:
      !!draft &&
      JSON.stringify(bodyOf(draft)) !== JSON.stringify(bodyOf(saved!)),
    open: (next: Draft | null) =>
      setState(({ opened }) => ({
        draft: next,
        saved: next,
        opened: opened + 1
      })),
    change: (change: Partial<Draft>) =>
      setState((now) => ({ ...now, draft: { ...now.draft!, ...change } })),
    /** The stored prompt takes the form's place, with the ids of its new answers. */
    stored: (prompt: Prompt) =>
      setState((now) => ({
        ...now,
        draft: draftOf(prompt),
        saved: draftOf(prompt)
      })),
    // Joins both, so that the next save keeps it and unsaved typing still counts as unsaved.
    // An add moves the version stamp; the reply's version becomes what the editor holds.
    added: (promptId: string, answer: Answer, version?: number) =>
      setState((now) => {
        if (now.draft?._id !== promptId) return now;
        const join = (held: Draft) => ({
          ...held,
          ...(version !== undefined && { version }),
          answers: [...held.answers, draftAnswer(answer)]
        });
        return { ...now, draft: join(now.draft), saved: join(now.saved!) };
      })
  };
}

/** The prompt being written, and saving or deleting it; `onWritten` follows either. */
export function usePromptEditor(onWritten: () => void) {
  const prompt = useOpenPrompt();
  const { busy, run } = useBusy();
  const toast = useToast();
  const { draft } = prompt;

  const send = (fallback: string, action: () => Promise<void>) =>
    run(async () => {
      try {
        await action();
      } catch (error) {
        toast(failureOf(error, fallback));
      } finally {
        // Also after a refusal: the prompt may be gone or changed.
        onWritten();
      }
    });

  const save = () => {
    // The server would refuse an unfinished draft: say so before anything is sent.
    const problem = draftProblem(draft!);
    if (problem) {
      toast(problem);
      return;
    }
    send("Failed to save the prompt.", async () => {
      const { _id } = draft!;
      const reply = await api<{ message: string; prompt: Prompt }>(
        _id ? `${PATH}/${_id}` : PATH,
        {
          method: _id ? "PUT" : "POST",
          body: bodyOf(draft!),
          fallback: "Failed to save the prompt."
        }
      );
      prompt.stored(reply.prompt);
      toast(reply.message, true);
    });
  };

  const remove = () => {
    if (!window.confirm("Delete this prompt? This cannot be undone.")) return;
    send("Failed to delete the prompt.", async () => {
      const reply = await api<{ message: string }>(`${PATH}/${draft!._id}`, {
        method: "DELETE",
        body: { version: draft!.version },
        fallback: "Failed to delete the prompt."
      });
      prompt.open(null);
      toast(reply.message, true);
    });
  };

  /** Runs `action` unless unsaved text would be lost and the answer is no. */
  const leave = (action: () => void) => {
    if (!prompt.dirty || window.confirm("Discard your unsaved changes?")) {
      action();
    }
  };

  return { ...prompt, busy, run, save, remove, leave };
}
