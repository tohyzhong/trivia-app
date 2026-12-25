/** Players' reports since an admin last decided on a question. */
interface Reports {
  reportCount?: number;
  reportReasons?: { reason: string; count: number }[];
  /** The stored version: every change to the question moves it on. */
  __v?: number;
}

/** What the AI screen said of a player's submission; absent when it was not screened. */
interface Screened {
  screen?: {
    verdict: "ok" | "hold" | "reject";
    /** What stopped the screen; set only on a held one it never ran for. */
    reason?: "rate" | "share";
  };
}

export interface ClassicQuestion extends Reports, Screened {
  type: "classic";
  _id: string;
  question: string;
  options?: string[];
  correctOption: number;
  explanation?: string;
  category?: string;
  difficulty: number;
  approved?: boolean;
  createdBy?: string;
  approvedBy?: string;
}

/** The right to use a picture, as the question routes take it. */
export interface RightsClaim {
  confirmed: true;
  source: string;
}

/** The claim as a question stores it. The name is gone with a deleted account. */
export interface PictureRights {
  confirmedBy?: string;
  source: string;
  at: string;
}

export interface KnowledgeQuestion extends Reports, Screened {
  type: "knowledge";
  _id: string;
  question: string;
  correctOption: string;
  difficulty: number;
  approved?: boolean;
  createdBy?: string;
  approvedBy?: string;
  /** Absent on questions stored before the claim was asked for. */
  rights?: PictureRights;
}

export type Question = ClassicQuestion | KnowledgeQuestion;

/**
 * Whether a queued question is already in play, so it is listed only for its reports. A waiting one
 * is marked `approved: false`; the questions the game shipped with carry no mark.
 */
export const inPlay = ({ reportCount, approved }: Question) =>
  reportCount > 0 && approved !== false;
