import React from "react";
import { AgGridReact } from "ag-grid-react";
import { ColDef, ICellRendererParams } from "ag-grid-community";
import ActionButton from "../../ActionButton";
import { difficultyError } from "../submissionForm";
import CategorySelect from "./CategorySelect";
import { listedCategory } from "./listedCategory";
import type { Queue } from "./moderationTypes";
import { withKey, type useGridInputs } from "./useGridInputs";
import type { ClassicQuestion, Question } from "../questionTypes";

type Cell = ICellRendererParams<Question>;

interface QuestionGridProps {
  mode: string;
  queue: Queue;
  inputs: ReturnType<typeof useGridInputs>;
  onApprove: (questionId: string) => void;
  onReject: (questionId: string) => void;
  onOpen: (question: Question) => void;
}

const CENTERED = {
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  alignItems: "center"
} as const;

const categoryColumn = ({
  queue: { categories },
  inputs: { selectedCategories, setSelectedCategories }
}: QuestionGridProps): ColDef<Question> => ({
  headerName: "Category",
  field: "category",
  sortable: false,
  maxWidth: 180,
  flex: 2,
  cellStyle: { ...CENTERED, gap: "8px" },
  cellRenderer: ({ data }: Cell) => (
    <div>
      <CategorySelect
        className="category-select"
        categories={categories}
        value={
          selectedCategories[data._id] ??
          listedCategory(categories, (data as ClassicQuestion).category)
        }
        onChange={(e) =>
          setSelectedCategories(withKey(data._id, e.target.value))
        }
      />
    </div>
  )
});

const KNOWLEDGE_COLUMNS: ColDef<Question>[] = [
  {
    headerName: "Answer",
    field: "correctOption",
    sortable: false,
    filter: true,
    maxWidth: 180,
    flex: 2,
    cellStyle: { ...CENTERED, gap: "8px" }
  },
  {
    headerName: "Contributor",
    field: "createdBy",
    sortable: false,
    filter: true,
    maxWidth: 200,
    flex: 1.5,
    cellStyle: {
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      fontStyle: "italic"
    }
  }
];

const difficultyColumn = ({
  inputs: { editedDifficulties, setEditedDifficulties }
}: QuestionGridProps): ColDef<Question> => ({
  headerName: "Difficulty",
  field: "difficulty",
  maxWidth: 100,
  flex: 1,
  cellStyle: CENTERED,
  cellRenderer: ({ data }: Cell) => {
    const text = editedDifficulties[data._id] ?? String(data.difficulty);
    return (
      <input
        type="number"
        min={1}
        max={5}
        value={text}
        onChange={(e) =>
          setEditedDifficulties(withKey(data._id, e.target.value))
        }
        onClick={(e) => e.stopPropagation()}
        className="category-select"
        style={{
          textAlign: "center",
          width: "100%",
          borderColor: difficultyError(text) ? "red" : "#ccc"
        }}
      />
    );
  }
});

const actionsColumn = ({
  queue: { busyIds },
  onApprove,
  onReject
}: QuestionGridProps): ColDef<Question> => ({
  headerName: "Actions",
  maxWidth: 250,
  sortable: false,
  flex: 1,
  cellStyle: CENTERED,
  cellRenderer: ({ data }: Cell) => (
    <div style={{ display: "flex", gap: "8px" }}>
      <ActionButton
        className="approve-button loading-button"
        onClick={() => onApprove(data._id)}
        busy={busyIds.has(data._id)}
      >
        Approve
      </ActionButton>

      <ActionButton
        className="reject-button loading-button"
        onClick={() => onReject(data._id)}
        busy={busyIds.has(data._id)}
      >
        Reject
      </ActionButton>
    </div>
  )
});

const columnsOf = (props: QuestionGridProps): ColDef<Question>[] => [
  {
    headerName: "Question",
    field: "question",
    flex: 3,
    cellStyle: {
      cursor: "pointer",
      textDecoration: "underline",
      wordBreak: "break-word",
      textAlign: "center"
    },
    autoHeight: true,
    wrapText: true,
    filter: true
  },
  ...(props.mode === "Classic" ? [categoryColumn(props)] : KNOWLEDGE_COLUMNS),
  difficultyColumn(props),
  actionsColumn(props)
];

/**
 * The unapproved questions of one game type, with the moderator's inputs and the approve and reject
 * actions, or why there are none to show.
 */
const QuestionGrid: React.FC<QuestionGridProps> = (props) => {
  const { mode, queue, onOpen } = props;
  const waiting: Question[] =
    mode === "Classic" ? queue.classicQuestions : queue.knowledgeQuestions;
  if (queue.isLoading) return <p>Loading...</p>;
  if (queue.loadError)
    return (
      <div role="alert">
        <p style={{ color: "black", textShadow: "none" }}>{queue.loadError}</p>
        <button className="approve-button" onClick={queue.retry}>
          Retry
        </button>
      </div>
    );
  if (waiting.length === 0)
    return (
      <p style={{ color: "black", textShadow: "none" }}>
        You have no unapproved questions.
      </p>
    );
  return (
    <div className="ag-theme-alpine unapproved-questions-grid">
      <p>{queue.waitingTotal} waiting for review</p>
      <AgGridReact
        rowData={waiting}
        columnDefs={columnsOf(props)}
        pagination={true}
        paginationPageSize={10}
        paginationPageSizeSelector={[10, 20, 50]}
        domLayout="autoHeight"
        onCellClicked={(params) => {
          if (params.colDef.field === "question") onOpen(params.data);
        }}
      />
    </div>
  );
};

export default QuestionGrid;
