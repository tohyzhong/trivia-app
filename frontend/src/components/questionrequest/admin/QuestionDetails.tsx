import React from "react";
import ActionButton from "../../ActionButton";
import QuestionPicture from "../../picture/QuestionPicture";
import ClassicEditor from "./ClassicEditor";
import KnowledgeEditor from "./KnowledgeEditor";
import type { Queue } from "./moderationTypes";
import type { useDetailPanel } from "./useDetailPanel";
import type { useRemovals } from "./useRemovals";
import type { makeSaveEdit } from "./makeSaveEdit";
import type { ClassicQuestion, KnowledgeQuestion } from "../questionTypes";

interface QuestionDetailsProps {
  panel: ReturnType<typeof useDetailPanel>;
  queue: Queue;
  removals: ReturnType<typeof useRemovals>;
  onSave: ReturnType<typeof makeSaveEdit>;
}

const ACTIONS_STYLE = { display: "flex", gap: "10px", marginTop: "20px" };

const Actions: React.FC<{
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}> = ({ busy, onEdit, onDelete }) => (
  <div className="action-buttons" style={ACTIONS_STYLE}>
    <button className="approve-button" onClick={onEdit}>
      ✏️ Edit
    </button>
    <ActionButton
      className="reject-button loading-button"
      onClick={onDelete}
      busy={busy}
    >
      🗑️ Delete
    </ActionButton>
  </div>
);

const ClassicView: React.FC<{ question: ClassicQuestion }> = ({ question }) => (
  <>
    <label>
      <strong>Question:</strong>
    </label>{" "}
    {question.question}
    <label>
      <strong>Category:</strong>
    </label>{" "}
    {question.category}
    <label>
      <strong>Difficulty:</strong>
    </label>{" "}
    {question.difficulty}
    <label>
      <strong>Options:</strong>
    </label>
    <ul className="options-list-request">
      {question.options?.map((option, index) => (
        <li key={index}>{option}</li>
      ))}
    </ul>
    <label>
      <strong>Correct Option:</strong>{" "}
      {question.options?.[question.correctOption - 1]}
    </label>
    <label>
      <strong>Explanation:</strong> {question.explanation}
    </label>
  </>
);

const KnowledgeView: React.FC<{ question: KnowledgeQuestion }> = ({
  question
}) => (
  <>
    <label>
      <strong>Image:</strong>
    </label>
    <QuestionPicture
      stored={question.question}
      alt="Question image"
      style={{ display: "block", marginTop: "10px", height: "300px" }}
    />
    <label>
      <strong>Difficulty:</strong> {question.difficulty}
    </label>
    <label>
      <strong>Answer:</strong> {question.correctOption}
    </label>
    {question.createdBy && (
      <label>
        <strong>Contributor:</strong> {question.createdBy}
      </label>
    )}
  </>
);

/**
 * The panel for the question the moderator opened, if one is open: its content, or the form for
 * editing it.
 */
const QuestionDetails: React.FC<QuestionDetailsProps> = ({
  panel,
  queue,
  removals,
  onSave
}) => {
  const { selectedQuestion: question, setEditModeQuestionId } = panel;
  if (!question) return null;
  const editing = panel.editModeQuestionId === question._id;
  const busy = queue.busyIds.has(question._id);
  const stopEditing = () => setEditModeQuestionId(null);

  return (
    <div className="question-details-request">
      <h3>Question Details</h3>
      {editing && question.type === "classic" && (
        <ClassicEditor
          key={question._id}
          question={question}
          categories={queue.categories}
          busy={busy}
          onSave={(edited, category) => onSave(edited, { category })}
          onCancel={stopEditing}
        />
      )}
      {editing && question.type === "knowledge" && (
        <KnowledgeEditor
          key={question._id}
          question={question}
          busy={busy}
          onSave={(edited, pictureLoads) => onSave(edited, { pictureLoads })}
          onCancel={stopEditing}
        />
      )}
      {!editing && (
        <>
          {question.type === "classic" ? (
            <ClassicView question={question} />
          ) : (
            <KnowledgeView question={question} />
          )}
          <Actions
            busy={busy}
            onEdit={() => setEditModeQuestionId(question._id)}
            onDelete={() =>
              removals.setReasonFor({
                action: "delete",
                id: question._id,
                question
              })
            }
          />
        </>
      )}
    </div>
  );
};

export default QuestionDetails;
