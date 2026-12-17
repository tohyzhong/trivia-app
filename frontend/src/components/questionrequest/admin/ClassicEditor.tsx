import React, { useState } from "react";
import ActionButton from "../../ActionButton";
import { listedCategory } from "./listedCategory";
import NumberField from "./NumberField";
import CategorySelect, { OTHER } from "./CategorySelect";
import { CLASSIC_OPTIONS, CONTRIBUTOR_PREFIX } from "./validateEdit";
import type { ClassicQuestion } from "../questionTypes";

interface ClassicEditorProps {
  question: ClassicQuestion;
  categories: string[];
  /** An action is running on this question: Save shows it and does nothing. */
  busy: boolean;
  /** The edited question and its category (the typed one when "Other" was chosen). */
  onSave: (edited: ClassicQuestion, category: string) => void;
  onCancel: () => void;
}

interface CategoryFieldsProps {
  categories: string[];
  category: string;
  onCategory: (category: string) => void;
  manual: string;
  onManual: (text: string) => void;
}

/** The category dropdown, with a text box for a category that is not listed. */
const CategoryFields: React.FC<CategoryFieldsProps> = ({
  categories,
  category,
  onCategory,
  manual,
  onManual
}) => (
  <>
    <label>
      <strong>Category:</strong>
    </label>
    <CategorySelect
      categories={categories}
      value={category}
      onChange={(e) => onCategory(e.target.value)}
    />

    {category === OTHER && (
      <input
        type="text"
        placeholder="Please Enter a Category"
        className="manual-category-input"
        value={manual}
        onChange={(e) => onManual(e.target.value)}
      />
    )}
  </>
);

/** The question text; a contributed question's "[Contributed by name]" start is shown, not editable. */
const QuestionField: React.FC<{
  text: string;
  onChange: (text: string) => void;
}> = ({ text, onChange }) => {
  const prefix = text.match(CONTRIBUTOR_PREFIX)?.[0] ?? "";
  return (
    <div className="editor-question">
      {prefix && (
        <span className="editor-contributor">{prefix}</span>
      )}
      <textarea
        value={text.replace(prefix, "")}
        onChange={(e) => onChange(prefix + e.target.value)}
      />
    </div>
  );
};

const OptionFields: React.FC<{
  options: string[];
  onChange: (options: string[]) => void;
}> = ({ options, onChange }) => (
  <div className="editor-options">
    {options.map((option, index) => (
      <input
        type="text"
        key={index}
        value={option}
        onChange={(e) =>
          onChange(options.map((o, i) => (i === index ? e.target.value : o)))
        }
      />
    ))}
  </div>
);

/**
 * The form for editing a classic question. It keeps its own draft: nothing leaves it until Save,
 * and closing it (Cancel, or another question) drops the draft and the category pick with it.
 */
const ClassicEditor: React.FC<ClassicEditorProps> = ({
  question,
  categories,
  busy,
  onSave,
  onCancel
}) => {
  const [draft, setDraft] = useState<ClassicQuestion>(question);
  const [category, setCategory] = useState(
    listedCategory(categories, question.category)
  );
  const [manualCategory, setManualCategory] = useState("");

  const setField = <K extends keyof ClassicQuestion>(
    field: K,
    value: ClassicQuestion[K]
  ) => setDraft((prev) => ({ ...prev, [field]: value }));

  return (
    <>
      <label>
        <strong>Question:</strong>
      </label>
      <QuestionField
        text={draft.question}
        onChange={(text) => setField("question", text)}
      />

      <CategoryFields
        categories={categories}
        category={category}
        onCategory={setCategory}
        manual={manualCategory}
        onManual={setManualCategory}
      />

      <NumberField
        label="Difficulty (1-5):"
        min={1}
        max={5}
        value={draft.difficulty}
        onChange={(value) => setField("difficulty", value)}
      />

      <label>
        <strong>Options:</strong>
      </label>
      <OptionFields
        options={draft.options ?? []}
        onChange={(options) => setField("options", options)}
      />

      <NumberField
        label="Correct Option (1-based index):"
        min={1}
        max={CLASSIC_OPTIONS}
        value={draft.correctOption}
        onChange={(value) => setField("correctOption", value)}
      />

      <label>
        <strong>Explanation:</strong>
      </label>
      <textarea
        value={draft.explanation || ""}
        onChange={(e) => setField("explanation", e.target.value)}
      />

      <div className="editor-row">
        <ActionButton
          className="approve-button loading-button"
          onClick={() =>
            onSave(draft, category === OTHER ? manualCategory.trim() : category)
          }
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

export default ClassicEditor;
