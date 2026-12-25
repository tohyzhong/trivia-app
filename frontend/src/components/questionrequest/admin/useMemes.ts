import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import { useBusy } from "../../../hooks/useBusy";
import { api, ApiError, failureOf } from "../../../utils/api";

const PATH = "/api/twentyq-memes";
const LOAD_FAILED = "Failed to load the memes.";
const SEARCH_PAUSE_MS = 200;
/** How many memes the server sends at a time. */
export const PAGE_SIZE = 50;

export interface Meme {
  _id: string;
  /** The stored change stamp: a save names the one it was made from. */
  __v: number;
  name: string;
  aliases: string[];
  description: string;
  approved: boolean;
}

/** What the form holds: the aliases as one line, and no `_id` for a meme not yet saved. */
export type Draft = Omit<Meme, "_id" | "__v" | "aliases"> & {
  _id?: string;
  __v?: number;
  aliases: string;
};

export interface MemePage {
  memes: Meme[];
  page: number;
  pages: number;
  total: number;
}

export const BLANK: Draft = {
  name: "",
  aliases: "",
  description: "",
  approved: true
};

export const draftOf = ({ aliases, ...meme }: Meme): Draft => ({
  ...meme,
  aliases: aliases.join(", ")
});

// A new meme is always approved, so only a saved one sends the flag and its stamp.
const bodyOf = (draft: Draft) => ({
  name: draft.name,
  aliases: draft.aliases
    .split(",")
    .map((alias) => alias.trim())
    .filter(Boolean),
  description: draft.description,
  ...(draft._id && { approved: draft.approved, __v: draft.__v })
});

const loadPage = (q: string, page: number) =>
  api<MemePage>(`${PATH}?page=${page}&q=${encodeURIComponent(q)}`, {
    fallback: LOAD_FAILED
  });

/**
 * One page of the memes matching the searched text, asked for once the typing pauses. Only the
 * latest request may change the screen; `loading` says the rows shown are not yet its answer.
 */
export function useMemeList() {
  const [text, setText] = useState("");
  const [{ q, page }, setSearch] = useState({ q: "", page: 1 });
  const [list, setList] = useState<MemePage | null>(null);
  const [error, setLoadError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [answered, setAnswered] = useState("");

  useEffect(() => {
    if (text === q) return;
    const timer = setTimeout(
      () => setSearch({ q: text, page: 1 }),
      SEARCH_PAUSE_MS
    );
    return () => clearTimeout(timer);
  }, [text, q]);

  useEffect(() => {
    let stale = false;
    const load = async () => {
      setLoadError(null);
      try {
        const found = await loadPage(q, page);
        if (stale) return;
        // The only meme of the last page was deleted.
        if (!found.memes.length && page > 1)
          return setSearch({ q, page: page - 1 });
        setList(found);
      } catch (failed) {
        if (stale) return;
        setLoadError(failureOf(failed, LOAD_FAILED));
      }
      setAnswered(`${page}/${reloads}/${q}`);
    };
    load();
    return () => {
      stale = true;
    };
  }, [q, page, reloads]);

  return {
    text,
    list,
    error,
    loading: text !== q || answered !== `${page}/${reloads}/${q}`,
    search: setText,
    turnTo: (next: number) => setSearch({ q, page: next }),
    reload: () => setReloads((count) => count + 1),
    /** The stored meme as it is now, if it is still on this page. */
    find: async (id: string) =>
      (await loadPage(q, page)).memes.find((meme) => meme._id === id)
  };
}

interface Open {
  draft: Draft | null;
  /** The draft as it was opened or last saved. */
  saved: Draft | null;
  /** Counts the memes opened, so the form of one is not the form of the next. */
  opened: number;
  /** Where the focus belongs once the form is closed: a row, or else the search field. */
  returnTo: { id?: string } | null;
}

const NOTHING_OPEN: Open = {
  draft: null,
  saved: null,
  opened: 0,
  returnTo: null
};

/** The meme in the form, against what it held when it was opened or last saved. */
function useOpenMeme() {
  const [state, setState] = useState(NOTHING_OPEN);
  const { draft, saved } = state;

  const open = (next: Draft) =>
    setState((now) => ({
      draft: next,
      saved: next,
      opened: now.opened + 1,
      returnTo: null
    }));

  const close = (id?: string) =>
    setState((now) => ({
      ...now,
      draft: null,
      saved: null,
      returnTo: { id }
    }));

  return {
    ...state,
    dirty:
      !!draft &&
      JSON.stringify(bodyOf(draft)) !== JSON.stringify(bodyOf(saved)),
    open,
    close,
    change: (change: Partial<Draft>) =>
      setState((now) => ({ ...now, draft: { ...now.draft, ...change } })),
    /** What was typed while the save was on its way stays, and still counts as unsaved. */
    markSaved: (sent: Draft, stamp: { _id: string; __v: number }) =>
      setState((now) =>
        now.draft
          ? {
              ...now,
              draft: { ...now.draft, ...stamp },
              saved: { ...sent, ...stamp }
            }
          : now
      )
  };
}

/** The meme being written, and saving or deleting it. */
export function useMemeDraft(memes: ReturnType<typeof useMemeList>) {
  const dispatch = useDispatch();
  const meme = useOpenMeme();
  const [pending, setPending] = useState<"save" | "delete" | null>(null);
  const { busy, run } = useBusy();
  const { draft, open, close } = meme;
  const toast = (errorMessage: string, success = false) =>
    dispatch(setError({ errorMessage, success }));

  // Whatever the answer, the list is read again: the meme may be gone or changed.
  const send = (
    what: "save" | "delete",
    action: () => Promise<string>,
    onRefused: (error: unknown) => void
  ) =>
    run(async () => {
      setPending(what);
      try {
        toast(await action(), true);
      } catch (error) {
        toast(failureOf(error, `Failed to ${what} the meme.`));
        if (error instanceof ApiError && error.status === 404) close();
        onRefused(error);
      } finally {
        setPending(null);
        memes.reload();
      }
    });

  // Someone else saved the meme since it was opened.
  const whenStale = (onStale: () => void) => (error: unknown) => {
    if (error instanceof ApiError && error.status === 409) onStale();
  };

  const save = (onStale: () => void) =>
    send(
      "save",
      async () => {
        const { _id } = draft;
        const { meme: stored } = await api<{ meme: Meme }>(
          _id ? `${PATH}/${_id}` : PATH,
          {
            method: _id ? "PUT" : "POST",
            body: bodyOf(draft),
            fallback: "Failed to save the meme."
          }
        );
        meme.markSaved(draft, { _id: stored._id, __v: stored.__v });
        return "Meme saved.";
      },
      whenStale(onStale)
    );

  const remove = (onStale: () => void) =>
    send(
      "delete",
      async () => {
        await api(`${PATH}/${draft._id}`, {
          method: "DELETE",
          body: { __v: draft.__v },
          fallback: "Failed to delete the meme."
        });
        close();
        return "Meme deleted.";
      },
      whenStale(onStale)
    );

  /** Replaces the open meme by the stored one, or closes it if that is gone. */
  const reloadOpen = async () => {
    try {
      const found = await memes.find(draft._id);
      if (found) open(draftOf(found));
      else close();
    } catch (error) {
      toast(failureOf(error, LOAD_FAILED));
    }
  };

  return { ...meme, pending, busy, save, remove, reloadOpen };
}
