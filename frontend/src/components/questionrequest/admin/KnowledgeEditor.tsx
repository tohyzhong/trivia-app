import React, { useState } from "react";
import ActionButton from "../../ActionButton";
import NumberField from "./NumberField";
import { useImageProbe } from "../../../hooks/useImageProbe";
import type { KnowledgeQuestion } from "../questionTypes";

interface KnowledgeEditorProps {
  question: KnowledgeQuestion;
  /** An action is running on this question: Save shows it and does nothing. */
  busy: boolean;
  /** The edited question, and whether its picture loads (null while that is not known yet). */
  onSave: (edited: KnowledgeQuestion, pictureLoads: boolean | null) => void;
  onCancel: () => void;
}

/**
 * The form for editing a knowledge question: its picture address, difficulty and answer. It keeps
 * its own draft, so Cancel (or another question) drops what was typed. The picture is loaded once
 * typing pauses, to tell the moderator's Save whether the address is an image.
 */
const KnowledgeEditor: React.FC<KnowledgeEditorProps> = ({
  question,
  busy,
  onSave,
  onCancel
}) => {
  const [draft, setDraft] = useState<KnowledgeQuestion>(question);
  const pictureLoads = useImageProbe(draft.question);
  const setField = <K extends keyof KnowledgeQuestion>(
    field: K,
    value: KnowledgeQuestion[K]
  ) => setDraft((prev) => ({ ...prev, [field]: value }));

  return (
    <>
      <label>
        <strong>Image URL: </strong>
      </label>
      <input
        type="text"
        value={draft.question}
        onChange={(e) => setField("question", e.target.value)}
      />
      <img
        src={draft.question}
        alt="Preview"
        style={{ display: "block", marginTop: "10px", height: "300px" }}
      />

      <NumberField
        label="Difficulty:"
        min={1}
        max={5}
        value={draft.difficulty}
        onChange={(value) => setField("difficulty", value)}
      />

      <label>
        <strong>Answer: </strong>
      </label>
      <input
        type="text"
        value={draft.correctOption}
        onChange={(e) => setField("correctOption", e.target.value)}
      />

      <div
        className="action-buttons"
        style={{ display: "flex", gap: "10px", marginTop: "20px" }}
      >
        <ActionButton
          className="approve-button loading-button"
          onClick={() => onSave(draft, pictureLoads)}
          busy={busy}
        >
          Save
        </ActionButton>
        <button className="reject-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  );
};

export default KnowledgeEditor;
