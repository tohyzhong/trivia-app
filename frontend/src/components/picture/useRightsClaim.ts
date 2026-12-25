import { useState } from "react";
import type { RightsClaim } from "../questionrequest/questionTypes";

const CONFIRM = "Confirm that you have the right to use this picture.";
const WEB_LINK = "Enter a web link that starts with http:// or https://.";
const TOO_LONG = "The source link must be at most 300 characters long.";

const isWebLink = (text: string) => {
  try {
    const { protocol, username, password } = new URL(text);
    return ["http:", "https:"].includes(protocol) && !username && !password;
  } catch {
    return false;
  }
};

// The server checks the same; here each problem is named under its field before anything is sent.
const sourceProblem = (source: string) => {
  if (source.length > 300) return TOO_LONG;
  return isWebLink(source) ? null : WEB_LINK;
};

interface Problems {
  confirmed?: string | null;
  source?: string | null;
}

/** The tick and the source link that go with a question's picture. */
export function useRightsClaim() {
  const [confirmed, setConfirmed] = useState(false);
  const [source, setSource] = useState("");
  const [problems, setProblems] = useState<Problems>({});
  const dropProblem = (field: keyof Problems) =>
    setProblems((found) => ({ ...found, [field]: null }));

  return {
    confirmed,
    source,
    problems,
    setConfirmed: (value: boolean) => {
      setConfirmed(value);
      dropProblem("confirmed");
    },
    setSource: (value: string) => {
      setSource(value);
      dropProblem("source");
    },
    /** The claim to send, or null with each problem shown under its field. */
    check: (): RightsClaim | null => {
      const link = source.trim();
      const found = {
        confirmed: confirmed ? null : CONFIRM,
        source: sourceProblem(link)
      };
      setProblems(found);
      return found.confirmed || found.source
        ? null
        : { confirmed: true, source: link };
    },
    clear: () => {
      setConfirmed(false);
      setSource("");
      setProblems({});
    }
  };
}
