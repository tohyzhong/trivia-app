import React from "react";
import ActionButton from "../../ActionButton";
import QuestionPicture from "../../picture/QuestionPicture";
import "../../../styles/picture.css";
import ClassicEditor from "./ClassicEditor";
import KnowledgeEditor from "./KnowledgeEditor";
import type { Queue } from "./moderationTypes";
import type { useDetailPanel } from "./useDetailPanel";
import type { useRemovals } from "./useRemovals";
import type { makeSaveEdit } from "./makeSaveEdit";
import type {
  ClassicQuestion,
  KnowledgeQuestion,
  PictureRights
} from "../questionTypes";

interface QuestionDetailsProps {
  panel: ReturnType<typeof useDetailPanel>;
  queue: Queue;
  removals: ReturnType<typeof useRemovals>;
  onSave: ReturnType<typeof makeSaveEdit>;
}

const Actions: React.FC<{
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}> = ({ busy, onEdit, onDelete }) => (
  <div className="action-buttons editor-row">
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

const dayOf = (at: string) =>
  new Date(at).toLocaleDateString("en-US", {
    dateStyle: "medium",
    timeZone: "UTC"
  });

// The source came from an uploader: it is a link only when it is a web address.
const Rights: React.FC<{ rights: PictureRights }> = ({
  rights: { source, confirmedBy, at }
}) => (
  <>
    <label className="rights-source">
      <strong>Source:</strong>{" "}
      {/^https?:\/\//.test(source) ? (
        <a href={source} target="_blank" rel="noopener noreferrer">
          {source}
        </a>
      ) : (
        source
      )}
    </label>
    <label>
      <strong>
        {confirmedBy ? "Rights confirmed by:" : "Rights confirmed on:"}
      </strong>{" "}
      {confirmedBy && `${confirmedBy} on `}
      {dayOf(at)}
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
    {question.rights?.source ? (
      <Rights rights={question.rights} />
    ) : (
      <label>
        <strong>Rights:</strong> not recorded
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
    <section
      className="question-details-request"
      aria-labelledby="question-details"
    >
      {/* Focusable: it takes the focus when a reload removes the editor. */}
      <h3 id="question-details" tabIndex={-1}>
        Question Details
      </h3>
      {editing && question.type === "classic" && (
        <ClassicEditor
          key={question._id}
          question={question}
          categories={queue.categories}
          busy={busy}
          onSave={onSave}
          onCancel={stopEditing}
        />
      )}
      {editing && question.type === "knowledge" && (
        <KnowledgeEditor
          key={question._id}
          question={question}
          busy={busy}
          onSave={onSave}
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
    </section>
  );
};

export default QuestionDetails;
