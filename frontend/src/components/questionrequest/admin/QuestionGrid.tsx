import React from "react";
import { AgGridReact } from "ag-grid-react";
import { ColDef, ICellRendererParams } from "ag-grid-community";
import ActionButton from "../../ActionButton";
import { difficultyError } from "../submissionForm";
import CategorySelect from "./CategorySelect";
import { listedCategory } from "./listedCategory";
import type { Queue } from "./moderationTypes";
import { withKey, type useGridInputs } from "./useGridInputs";
import { inPlay, type ClassicQuestion, type Question } from "../questionTypes";

type Cell = ICellRendererParams<Question>;

interface QuestionGridProps {
  mode: string;
  queue: Queue;
  inputs: ReturnType<typeof useGridInputs>;
  onApprove: (questionId: string) => void;
  onReject: (questionId: string) => void;
  onOpen: (question: Question) => void;
  onKeep: (question: Question) => void;
  onDelete: (question: Question) => void;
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
  minWidth: 176,
  maxWidth: 180,
  flex: 2,
  cellStyle: { ...CENTERED, gap: "8px" },
  cellRenderer: ({ data }: Cell) =>
    inPlay(data) ? (
      <span>{(data as ClassicQuestion).category}</span>
    ) : (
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
    minWidth: 144,
    maxWidth: 180,
    flex: 2,
    cellStyle: { ...CENTERED, gap: "8px" }
  },
  {
    headerName: "Contributor",
    field: "createdBy",
    sortable: false,
    filter: true,
    minWidth: 144,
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
  minWidth: 96,
  maxWidth: 100,
  flex: 1,
  cellStyle: CENTERED,
  cellRenderer: ({ data }: Cell) => {
    if (inPlay(data)) return <span>{data.difficulty}</span>;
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

const reportsColumn: ColDef<Question> = {
  headerName: "Reports",
  field: "reportCount",
  sortable: false,
  minWidth: 140,
  maxWidth: 220,
  flex: 1.5,
  autoHeight: true,
  cellClass: "reports-cell",
  // The grid wraps a cell's content in its own elements, so the column needs one of its own.
  cellRenderer: ({ data }: Cell) =>
    data.reportCount ? (
      <div className="reports-summary">
        <strong>{data.reportCount}</strong>
        <span>
          {data.reportReasons
            ?.map(({ reason, count }) => `${reason} ${count}`)
            .join(", ")}
        </span>
      </div>
    ) : null
};

const actionsColumn = ({
  queue: { busyIds },
  onApprove,
  onReject,
  onKeep,
  onDelete
}: QuestionGridProps): ColDef<Question> => ({
  headerName: "Actions",
  // Wide enough for the buttons, so none is cut off on a phone.
  minWidth: 208,
  maxWidth: 320,
  sortable: false,
  flex: 2,
  autoHeight: true,
  cellStyle: CENTERED,
  cellRenderer: ({ data }: Cell) => {
    const button = (look: string, label: string, onClick: () => void) => (
      <ActionButton
        className={`${look}-button loading-button`}
        onClick={onClick}
        busy={busyIds.has(data._id)}
      >
        {label}
      </ActionButton>
    );
    return (
      <div className="queue-actions">
        {!inPlay(data) && (
          <>
            {button("approve", "Approve", () => onApprove(data._id))}
            {button("reject", "Reject", () => onReject(data._id))}
          </>
        )}
        {data.reportCount > 0 && button("approve", "Keep", () => onKeep(data))}
        {inPlay(data) && button("reject", "Delete", () => onDelete(data))}
      </div>
    );
  }
});

const columnsOf = (
  props: QuestionGridProps,
  reported: boolean
): ColDef<Question>[] => [
  {
    headerName: "Question",
    field: "question",
    minWidth: 180,
    flex: 3,
    minWidth: 192,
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
  ...(reported ? [reportsColumn] : []),
  ...(props.mode === "Classic" ? [categoryColumn(props)] : KNOWLEDGE_COLUMNS),
  difficultyColumn(props),
  actionsColumn(props)
];

/**
 * The questions of one game type to review (unapproved, or reported by players), with the
 * moderator's inputs and actions, or why there are none to show.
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
        No questions to review.
      </p>
    );
  return (
    <div className="ag-theme-alpine unapproved-questions-grid">
      <p>{queue.waitingTotal} to review</p>
      <AgGridReact
        rowData={waiting}
        columnDefs={columnsOf(
          props,
          waiting.some((question) => question.reportCount > 0)
        )}
        suppressColumnVirtualisation={true}
        pagination={true}
        paginationPageSize={10}
        paginationPageSizeSelector={[10, 20, 50]}
        domLayout="autoHeight"
        // Columns that do not fit a narrow screen scroll sideways instead of being squeezed; all
        // stay rendered, so keyboard and screen-reader users reach the off-screen ones.
        defaultColDef={{ minWidth: 100 }}
        suppressColumnVirtualisation
        onCellClicked={(params) => {
          if (params.colDef.field === "question") onOpen(params.data);
        }}
      />
    </div>
  );
};

export default QuestionGrid;
