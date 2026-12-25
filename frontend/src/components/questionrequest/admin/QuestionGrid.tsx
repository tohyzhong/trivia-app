import React from "react";
import { AgGridReact } from "ag-grid-react";
import { ColDef, ICellRendererParams } from "ag-grid-community";
import { useIsPhone } from "../../../hooks/useIsPhone";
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

const categoryColumn = ({
  queue: { categories },
  inputs: { selectedCategories, setSelectedCategories }
}: QuestionGridProps): ColDef<Question> => ({
  headerName: "Category",
  field: "category",
  sortable: false,
  maxWidth: 180,
  flex: 2,
  cellClass: "grid-cell-centered grid-cell-gap grid-cell-category",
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
    maxWidth: 180,
    flex: 2,
    cellClass: "grid-cell-centered grid-cell-gap"
  },
  {
    headerName: "Contributor",
    field: "createdBy",
    sortable: false,
    filter: true,
    maxWidth: 200,
    flex: 1.5,
    cellClass: "grid-cell-contributor"
  }
];

const difficultyColumn = ({
  inputs: { editedDifficulties, setEditedDifficulties }
}: QuestionGridProps): ColDef<Question> => ({
  headerName: "Difficulty",
  field: "difficulty",
  maxWidth: 100,
  flex: 1,
  cellClass: "grid-cell-centered",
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
        className={`category-select difficulty-input${difficultyError(text) ? " invalid" : ""}`}
      />
    );
  }
});

const reasonsOf = ({ reportReasons }: Question) =>
  reportReasons?.map(({ reason, count }) => `${reason} ${count}`).join(", ");

// A phone has no Reports column, so a reported question says it under its own text.
const phoneQuestion = ({ data }: Cell) => {
  const times = data.reportCount === 1 ? "1 time" : `${data.reportCount} times`;
  return (
    <div className="marked-question">
      <span>{data.question}</span>
      {data.reportCount > 0 && (
        <span className="question-reports">
          {[`Reported ${times}`, reasonsOf(data)].filter(Boolean).join(": ")}
        </span>
      )}
      {markOf(data)}
    </div>
  );
};

// A word and a sign for each verdict a moderator is told of, so colour is never the only cue.
const MARKS = {
  hold: ["❚❚", "Held"],
  reject: ["✕", "Rejected"]
} as const;

// An admin's decision is final: a question in play carries no mark.
const markOf = (question: Question) => {
  const verdict = question.screen?.verdict;
  if (inPlay(question) || (verdict !== "hold" && verdict !== "reject"))
    return null;
  const [sign, word] = MARKS[verdict];
  // A held mark with a reason is one the screen was refused, so it never read the words.
  const told =
    question.screen?.reason && verdict === "hold"
      ? `${word} (screen did not run)`
      : word;
  return (
    <span className={`screen-mark screen-${verdict}`}>
      <span aria-hidden="true">{sign}</span>
      {told}
    </span>
  );
};

const screenColumn: ColDef<Question> = {
  headerName: "AI screen",
  colId: "screen",
  sortable: false,
  minWidth: 140,
  maxWidth: 160,
  flex: 1,
  cellClass: "grid-cell-centered",
  cellRenderer: ({ data }: Cell) => markOf(data)
};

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
        <span>{reasonsOf(data)}</span>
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
  maxWidth: 320,
  sortable: false,
  flex: 2,
  autoHeight: true,
  cellClass: "grid-cell-centered grid-cell-actions",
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

// A phone has room for the question and its actions only; the opened question shows the rest.
const columnsOf = (
  props: QuestionGridProps,
  phone: boolean,
  waiting: Question[]
): ColDef<Question>[] => {
  const reported = waiting.some((question) => question.reportCount > 0);
  const marked = waiting.some(markOf);
  return [
    {
      headerName: "Question",
      field: "question",
      flex: 3,
      cellClass: "grid-cell-question",
      autoHeight: true,
      wrapText: true,
      filter: true,
      ...(phone && { minWidth: 192, cellRenderer: phoneQuestion })
    },
    ...(phone
      ? []
      : [
          ...(reported ? [reportsColumn] : []),
          ...(props.mode === "Classic"
            ? [categoryColumn(props)]
            : KNOWLEDGE_COLUMNS),
          difficultyColumn(props),
          ...(marked ? [screenColumn] : [])
        ]),
    {
      ...actionsColumn(props),
      // Wide enough for one stacked button, so none is cut off.
      ...(phone && { minWidth: 120 })
    }
  ];
};

/**
 * The questions of one game type to review (unapproved, or reported by players), with the
 * moderator's inputs and actions, or why there are none to show.
 */
const QuestionGrid: React.FC<QuestionGridProps> = (props) => {
  const { mode, queue, onOpen } = props;
  const phone = useIsPhone();
  const waiting: Question[] =
    mode === "Classic" ? queue.classicQuestions : queue.knowledgeQuestions;
  if (queue.isLoading) return <p>Loading...</p>;
  if (queue.loadError)
    return (
      <div role="alert">
        <p className="queue-message">{queue.loadError}</p>
        <button className="approve-button" onClick={queue.retry}>
          Retry
        </button>
      </div>
    );
  if (waiting.length === 0)
    return <p className="queue-message">No questions to review.</p>;
  return (
    <div className="ag-theme-alpine unapproved-questions-grid">
      <p>{queue.waitingTotal} to review</p>
      <AgGridReact
        rowData={waiting}
        columnDefs={columnsOf(props, phone, waiting)}
        suppressColumnVirtualisation={phone}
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
