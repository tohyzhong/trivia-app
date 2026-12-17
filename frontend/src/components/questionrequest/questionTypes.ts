/** Players' reports since an admin last decided on a question. */
interface Reports {
  reportCount?: number;
  reportReasons?: { reason: string; count: number }[];
}

export interface ClassicQuestion extends Reports {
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

export interface KnowledgeQuestion extends Reports {
  type: "knowledge";
  _id: string;
  question: string;
  correctOption: string;
  difficulty: number;
  approved?: boolean;
  createdBy?: string;
  approvedBy?: string;
}

export type Question = ClassicQuestion | KnowledgeQuestion;
