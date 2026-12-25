import React, { useEffect, useRef, useState } from "react";
import { Link, useBlocker } from "react-router-dom";
import { useSelector } from "react-redux";
import "../../../styles/adminapprovaldashboard.css";
import "../../../styles/phone-pages.css";
import "../../../styles/prompts.css";
import { RootState } from "../../../redux/store";
import { useIsPhone } from "../../../hooks/useIsPhone";
import ActionButton from "../../ActionButton";
import NoAccess from "../../noaccess/NoAccess";
import { isStaffRole } from "./staffRole";
import PromptList from "./PromptList";
import PromptAnswers from "./PromptAnswers";
import PromptSuggestions from "./PromptSuggestions";
import {
  blankAnswer,
  PATH,
  useLoaded,
  usePromptEditor,
  usePromptList,
  type DraftAnswer,
  type Suggestion
} from "./usePrompts";

const DASHBOARD = "/question-request/admin-dashboard";
const FORM = "prompt-form";

type Editor = ReturnType<typeof usePromptEditor>;

/** The choice to draw the prompt or keep it out, shown as a switch. */
const ApprovalSwitch: React.FC<{
  approved: boolean;
  onChange: (approved: boolean) => void;
}> = ({ approved, onChange }) => (
  <label className="prompt-switch">
    <span>Approved (can be drawn)</span>
    <input
      type="checkbox"
      role="switch"
      checked={approved}
      onChange={(e) => onChange(e.target.checked)}
    />
    <span className="prompt-switch-look" aria-hidden="true">
      {approved ? "On" : "Off"}
    </span>
  </label>
);

/** What a row of answer fields leads to: one more answer, a save, or the end of the prompt. */
const PromptActions: React.FC<{
  editor: Editor;
  phone: boolean;
  full: boolean;
  saved: boolean;
  onAdd: () => void;
}> = ({ editor, phone, full, saved, onAdd }) => (
  <div className="prompt-actions">
    <ActionButton
      variant="primary"
      busy={editor.busy}
      disabled={full}
      onClick={onAdd}
    >
      <span id="prompt-add-answer">Add answer</span>
    </ActionButton>
    {!phone && (
      <ActionButton type="submit" variant="success" busy={editor.busy}>
        Save
      </ActionButton>
    )}
    {saved && (
      <ActionButton variant="danger" busy={editor.busy} onClick={editor.remove}>
        Delete prompt
      </ActionButton>
    )}
  </div>
);

/** The prompt's text, with how many of its 140 characters are used. */
const QuestionField: React.FC<{
  question: string;
  onChange: (question: string) => void;
}> = ({ question, onChange }) => (
  <div className="prompt-field">
    <div className="prompt-label-row">
      <label htmlFor="prompt-question">Prompt</label>
      <span className="prompt-muted">{question.length} / 140</span>
    </div>
    <input
      id="prompt-question"
      type="text"
      maxLength={140}
      value={question}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);

const PromptForm: React.FC<{
  editor: Editor;
  phone: boolean;
}> = ({ editor, phone }) => {
  const [openAt, setOpenAt] = useState(0);
  // The row the next render should put the keyboard focus on; a ref, so no extra render.
  const focusAnswerAt = useRef<number | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const { draft, change, busy } = editor;
  const { _id, question, answers, approved } = draft!;

  // Runs after every render that could have moved the answers around.
  useEffect(() => {
    if (focusAnswerAt.current === null) return;
    const at = focusAnswerAt.current;
    focusAnswerAt.current = null;
    const root = formRef.current;
    const target =
      root?.querySelector<HTMLInputElement>(
        `input[aria-label="Name of answer ${at + 1}"]`
      ) ?? root?.querySelector<HTMLButtonElement>("#prompt-add-answer");
    target?.focus();
  });

  // The removed row's place decides what is focused and, on a phone, what is open next.
  const removeAnswer = (removed: DraftAnswer) => {
    const at = answers.indexOf(removed);
    const next = answers.filter((a) => a !== removed);
    change({ answers: next });
    setOpenAt((open) =>
      open > at ? open - 1 : open === at ? Math.min(at, next.length - 1) : open
    );
    focusAnswerAt.current = Math.min(at, next.length - 1);
  };

  const openAnswer = (at: number) => {
    setOpenAt(at);
    focusAnswerAt.current = at;
  };

  return (
    <form
      ref={formRef}
      id={FORM}
      className="prompt-form"
      onSubmit={(event) => {
        event.preventDefault();
        editor.save();
      }}
    >
      {/* Locked while a save runs: the stored prompt would otherwise take the form's
          place and throw away whatever was typed in between. */}
      <fieldset disabled={busy}>
        <QuestionField
          question={question}
          onChange={(value) => change({ question: value })}
        />
        {_id && (
          <ApprovalSwitch
            approved={approved}
            onChange={(value) => change({ approved: value })}
          />
        )}
        <PromptAnswers
          answers={answers}
          phone={phone}
          openAt={openAt}
          busy={busy}
          onOpen={openAnswer}
          onRemove={removeAnswer}
          onChange={(next) => change({ answers: next })}
        />
        <PromptActions
          editor={editor}
          phone={phone}
          full={answers.length >= 40}
          saved={!!_id}
          onAdd={() => {
            setOpenAt(answers.length);
            // The new row is the sensible place for the keyboard next.
            focusAnswerAt.current = answers.length;
            change({ answers: [...answers, blankAnswer()] });
          }}
        />
      </fieldset>
    </form>
  );
};

/** The phone's way back and Save, which lead the screen there. */
const PhoneTop: React.FC<{ editor: Editor; withSave: boolean }> = ({
  editor,
  withSave
}) => (
  <div className="prompt-top">
    <button
      type="button"
      disabled={editor.busy}
      onClick={() => editor.leave(() => editor.open(null))}
    >
      ◂ Back
    </button>
    <h2>{editor.draft!._id ? "Edit prompt" : "New prompt"}</h2>
    {withSave && (
      <button
        type="submit"
        form={FORM}
        className="action-button success"
        aria-disabled={editor.busy || undefined}
      >
        Save
      </button>
    )}
  </div>
);

/** The open prompt: its form and its queue. On a phone the way back and Save lead. */
const OpenPrompt: React.FC<{ editor: Editor; phone: boolean }> = ({
  editor,
  phone
}) => {
  const [tab, setTab] = useState<"editor" | "suggestions">("editor");
  const { _id, question } = editor.draft!;
  const queue = useLoaded<{ suggestions: Suggestion[] }>(
    _id ? `${PATH}/${_id}/suggestions` : null,
    "Failed to load the suggestions."
  );
  const count = queue.data?.suggestions.length;
  const tabButton = (of: typeof tab, label: string) => (
    <button type="button" aria-pressed={tab === of} onClick={() => setTab(of)}>
      {label}
    </button>
  );
  const suggestions = _id && (
    <PromptSuggestions
      promptId={_id}
      intro={
        phone
          ? `Typed by players, not on the list. ${question}`
          : "Answers players typed that are not on the list. Edit the name, choose a tier and add it, or dismiss it."
      }
      queue={queue}
      busy={editor.busy}
      run={editor.run}
      onAdded={editor.added}
    />
  );

  return (
    <div className="prompt-open">
      {phone && <PhoneTop editor={editor} withSave={tab === "editor"} />}
      {_id && (
        <div className="prompt-tabs">
          {tabButton("editor", "Editor")}
          {tabButton(
            "suggestions",
            count === undefined ? "Suggestions" : `Suggestions (${count})`
          )}
        </div>
      )}
      {/* Both tabs stay mounted, so typed names and tiers survive a switch. */}
      <div hidden={tab !== "editor"}>
        <PromptForm editor={editor} phone={phone} />
      </div>
      <div hidden={tab !== "suggestions"}>{suggestions}</div>
    </div>
  );
};

/** Arms the browser's own question before a reload or a closed tab loses typed text. */
function useAskBeforeUnload(armed: boolean) {
  useEffect(() => {
    if (!armed) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [armed]);
}

/** Asks before the router leaves a prompt with unsaved text, whatever link was used. */
function useAskBeforeLeaving(armed: boolean) {
  const blocker = useBlocker(armed);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("Discard your unsaved changes?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
}

const PromptScreen: React.FC = () => {
  const phone = useIsPhone();
  const list = usePromptList();
  const editor = usePromptEditor(list.reload);
  useAskBeforeUnload(editor.dirty);
  useAskBeforeLeaving(editor.dirty);
  const { draft } = editor;
  const listHeading = useRef<HTMLHeadingElement>(null);
  const hadDraft = useRef(false);
  useEffect(() => {
    if (draft) {
      hadDraft.current = true;
      return;
    }
    // A prompt that closed (deleted, or backed out of on a phone) leaves nothing to focus.
    if (hadDraft.current) {
      hadDraft.current = false;
      listHeading.current?.focus();
    }
  }, [draft]);
  // A phone shows the list or the open prompt, never both.
  const alone = phone && draft;

  return (
    <div className="admin-approval-dashboard prompt-editor phone-page phone-card">
      {!alone && (
        <div className="prompt-head">
          <h2 ref={listHeading} tabIndex={-1}>
            Prompts
          </h2>
          {/* The router's blocker asks before leaving unsaved text; the link only navigates. */}
          <Link className="meme-link" to={DASHBOARD}>
            Back to dashboard
          </Link>
        </div>
      )}
      <div className="prompt-panes">
        {!alone && (
          <PromptList
            list={list}
            openId={draft?._id}
            busy={editor.busy}
            onOpen={(next) => editor.leave(() => editor.open(next))}
          />
        )}
        {draft ? (
          <OpenPrompt key={editor.opened} editor={editor} phone={phone} />
        ) : (
          !phone && <p>Choose a prompt to edit, or add a new one.</p>
        )}
      </div>
    </div>
  );
};

/** Staff write the open prompts of Rare Hunt and Crowd Match and review what players suggest. */
const PromptEditor: React.FC = () => {
  const role = useSelector((state: RootState) => state.user.role);
  return isStaffRole(role) ? <PromptScreen /> : <NoAccess />;
};

export default PromptEditor;
