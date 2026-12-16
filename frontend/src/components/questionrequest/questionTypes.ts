export interface ClassicQuestion {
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

export interface KnowledgeQuestion {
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
