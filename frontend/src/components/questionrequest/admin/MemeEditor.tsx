import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import "../../../styles/adminapprovaldashboard.css";
import "../../../styles/phone-pages.css";
import "../../../styles/memeEditor.css";
import { RootState } from "../../../redux/store";
import { useIsPhone } from "../../../hooks/useIsPhone";
import ActionButton from "../../ActionButton";
import NoAccess from "../../noaccess/NoAccess";
import { isStaffRole } from "./staffRole";
import MemeList from "./MemeList";
import { useMemeDraft, useMemeList } from "./useMemes";

const DASHBOARD = "/question-request/admin-dashboard";

/** A question before something is lost, and what to do on a yes. */
interface Question {
  message: string;
  confirmLabel: string;
  action: () => void;
}

const ConfirmDialog: React.FC<{
  question: Question;
  onClose: () => void;
}> = ({ question: { message, confirmLabel, action }, onClose }) => {
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current!;
    // Modal, so the browser keeps focus inside and Escape cancels.
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="meme-dialog"
      aria-label={message}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <p>{message}</p>
      <div className="meme-actions">
        <ActionButton variant="plain" onClick={onClose}>
          Cancel
        </ActionButton>
        <ActionButton
          variant="danger"
          onClick={() => {
            onClose();
            action();
          }}
        >
          {confirmLabel}
        </ActionButton>
      </div>
    </dialog>
  );
};

const DescriptionField: React.FC<{
  value: string;
  onChange: (value: string) => void;
}> = ({ value, onChange }) => (
  <div className="meme-field">
    <div className="meme-label-row">
      <label htmlFor="meme-description">
        Description (the judge answers from this)
      </label>
      {/* The server counts the text without the spaces around it. */}
      <span id="meme-count" className="meme-muted">
        {value.trim().length.toLocaleString("en-US")} / 1,500 (50 to 1,500)
      </span>
    </div>
    <textarea
      id="meme-description"
      aria-describedby="meme-count meme-private"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
    <span id="meme-private" className="meme-muted">
      Players never see the description.
    </span>
  </div>
);

const ApprovedSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ checked, onChange }) => (
  <label className="meme-switch">
    <span>Approved (can be drawn)</span>
    <input
      type="checkbox"
      role="switch"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
    <span className="meme-switch-look" aria-hidden="true">
      {checked ? "On" : "Off"}
    </span>
  </label>
);

/** The open meme. On a phone the way back and Save lead, as the list is not beside it. */
const MemeForm: React.FC<{
  editor: ReturnType<typeof useMemeDraft>;
  phone: boolean;
  onBack: () => void;
  onSave: () => void;
  onDelete: () => void;
}> = ({ editor, phone, onBack, onSave, onDelete }) => {
  const { draft, change, pending } = editor;
  const saveButton = (
    <ActionButton type="submit" variant="success" busy={pending === "save"}>
      Save
    </ActionButton>
  );

  return (
    <form
      className="meme-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {phone && (
        <div className="meme-top">
          <button type="button" disabled={editor.busy} onClick={onBack}>
            ◂ Back
          </button>
          <h2>{draft._id ? "Edit meme" : "New meme"}</h2>
          {saveButton}
        </div>
      )}
      <label className="meme-field">
        Name
        <input
          type="text"
          autoFocus
          maxLength={60}
          value={draft.name}
          onChange={(e) => change({ name: e.target.value })}
        />
      </label>
      <label className="meme-field">
        Aliases (up to 10)
        <input
          type="text"
          placeholder="Separate with commas"
          value={draft.aliases}
          onChange={(e) => change({ aliases: e.target.value })}
        />
      </label>
      <DescriptionField
        value={draft.description}
        onChange={(description) => change({ description })}
      />
      {draft._id && (
        <ApprovedSwitch
          checked={draft.approved}
          onChange={(approved) => change({ approved })}
        />
      )}
      <div className="meme-actions">
        {!phone && saveButton}
        {draft._id && (
          <ActionButton
            variant="danger"
            busy={pending === "delete"}
            onClick={onDelete}
          >
            Delete meme
          </ActionButton>
        )}
      </div>
    </form>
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

/** The editor's state with the questions asked before something typed or stored is lost. */
function useGuardedEditor() {
  const navigate = useNavigate();
  const memes = useMemeList();
  const editor = useMemeDraft(memes);
  const [question, setQuestion] = useState<Question | null>(null);
  useAskBeforeUnload(editor.dirty);

  const askReload = () =>
    setQuestion({
      message:
        "Someone else changed this meme, so your changes were not saved. Load the stored version and discard yours?",
      confirmLabel: "Reload",
      action: editor.reloadOpen
    });

  const leave = (action: () => void) =>
    editor.dirty
      ? setQuestion({
          message: "Discard your unsaved changes?",
          confirmLabel: "Discard",
          action
        })
      : action();

  return {
    memes,
    editor,
    question,
    answered: () => setQuestion(null),
    leave,
    toDashboard: (event: React.MouseEvent) => {
      if (!editor.busy && !editor.dirty) return;
      event.preventDefault();
      // A write on its way is waited for: the form cannot yet say what is unsaved.
      if (!editor.busy) leave(() => navigate(DASHBOARD));
    },
    save: () => editor.save(askReload),
    remove: () =>
      setQuestion({
        message: `Delete ${editor.saved.name}? This cannot be undone.`,
        confirmLabel: "Delete",
        action: () => editor.remove(askReload)
      })
  };
}

const MemeScreen: React.FC = () => {
  const phone = useIsPhone();
  const { memes, editor, question, leave, ...guarded } = useGuardedEditor();
  const { draft } = editor;
  // A phone shows the list or the open meme, never both.
  const alone = phone && draft;

  return (
    <div className="admin-approval-dashboard meme-editor phone-page phone-card">
      {!alone && (
        <div className="meme-head">
          <h2>Memes for Meme 20 Questions</h2>
          <Link
            className="meme-link"
            to={DASHBOARD}
            aria-disabled={editor.busy}
            onClick={guarded.toDashboard}
          >
            Back to dashboard
          </Link>
        </div>
      )}
      <div className="meme-panes">
        {!alone && (
          <MemeList
            memes={memes}
            openId={draft?._id}
            busy={editor.busy}
            returnTo={editor.returnTo}
            onOpen={(next) => leave(() => editor.open(next))}
          />
        )}
        {draft ? (
          <MemeForm
            key={editor.opened}
            editor={editor}
            phone={phone}
            onBack={() => leave(() => editor.close(draft._id))}
            onSave={guarded.save}
            onDelete={guarded.remove}
          />
        ) : (
          !phone && <p>Choose a meme to edit, or add a new one.</p>
        )}
      </div>
      {question && (
        <ConfirmDialog question={question} onClose={guarded.answered} />
      )}
    </div>
  );
};

/** Staff write the memes Meme 20 Questions hides, with the description its judge answers from. */
const MemeEditor: React.FC = () => {
  const role = useSelector((state: RootState) => state.user.role);
  return isStaffRole(role) ? <MemeScreen /> : <NoAccess />;
};

export default MemeEditor;
