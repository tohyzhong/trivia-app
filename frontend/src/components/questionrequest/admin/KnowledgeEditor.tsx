import React, { useState } from "react";
import ActionButton from "../../ActionButton";
import NumberField from "./NumberField";
import { useBusy } from "../../../hooks/useBusy";
import QuestionPictureField from "../../picture/QuestionPictureField";
import { useQuestionPicture } from "../../picture/useQuestionPicture";
import RightsFields from "../../picture/RightsFields";
import { useRightsClaim } from "../../picture/useRightsClaim";
import type { KnowledgeQuestion, RightsClaim } from "../questionTypes";

interface KnowledgeEditorProps {
  question: KnowledgeQuestion;
  /** An action is running on this question: Save shows it and does nothing. */
  busy: boolean;
  /** `claim` comes with a replacement picture only. */
  onSave: (
    edited: KnowledgeQuestion,
    category?: undefined,
    claim?: RightsClaim
  ) => void;
  onCancel: () => void;
}

/**
 * The form for editing a knowledge question: its picture, difficulty and answer. It keeps its own
 * draft, so Cancel (or another question) drops what was typed. A replacement picture is uploaded
 * on Save, and only with a claim of the right to use it.
 */
const KnowledgeEditor: React.FC<KnowledgeEditorProps> = ({
  question,
  busy,
  onSave,
  onCancel
}) => {
  const [draft, setDraft] = useState<KnowledgeQuestion>(question);
  const picture = useQuestionPicture();
  const rights = useRightsClaim();
  const uploading = useBusy();
  const setField = <K extends keyof KnowledgeQuestion>(
    field: K,
    value: KnowledgeQuestion[K]
  ) => setDraft((prev) => ({ ...prev, [field]: value }));

  const save = () =>
    uploading.run(async () => {
      if (!picture.chosen) return onSave(draft);
      const claim = rights.check();
      if (!claim) return;
      const path = await picture.upload(picture.chosen.photo);
      if (path) onSave({ ...draft, question: path }, undefined, claim);
    });

  return (
    <>
      <QuestionPictureField picture={picture} current={question.question} />

      <NumberField
        label="Difficulty:"
        min={1}
        max={5}
        value={draft.difficulty}
        onChange={(value) => setField("difficulty", value)}
      />

      <label htmlFor="knowledge-answer">
        <strong>Answer: </strong>
      </label>
      <input
        id="knowledge-answer"
        type="text"
        value={draft.correctOption}
        onChange={(e) => setField("correctOption", e.target.value)}
      />

      {picture.chosen && <RightsFields rights={rights} />}

      <div className="picture-actions">
        <ActionButton
          variant="success"
          onClick={save}
          busy={busy || uploading.busy}
        >
          Save
        </ActionButton>
        {/* An upload under way ends in a save, so it cannot be cancelled. */}
        <ActionButton
          variant="plain"
          onClick={() => !uploading.busy && onCancel()}
        >
          Cancel
        </ActionButton>
      </div>
    </>
  );
};

export default KnowledgeEditor;
