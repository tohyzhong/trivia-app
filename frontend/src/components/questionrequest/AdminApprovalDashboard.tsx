import React, { useState } from "react";
import "../../styles/adminapprovaldashboard.css";
import "../../styles/corpus-signals.css";
import "../../styles/phone-pages.css";
import "../../styles/memeEditor.css";
import "../../styles/screen-marks.css";
import "../../styles/prompts.css";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import NoAccess from "../noaccess/NoAccess";
import { motion } from "framer-motion";
import { setError } from "../../redux/errorSlice";
import { useQuestionQueue } from "./admin/useQuestionQueue";
import { useQuestionSearch } from "./admin/useQuestionSearch";
import { isStaffRole } from "./admin/staffRole";
import QuestionDetails from "./admin/QuestionDetails";
import SearchPanel from "./admin/SearchPanel";
import ModeButtons from "./admin/ModeButtons";
import DecisionPopups from "./admin/DecisionPopups";
import QuestionGrid from "./admin/QuestionGrid";
import { makeApproval } from "./admin/makeApproval";
import { queueActions } from "./admin/queueActions";
import { useDetailPanel } from "./admin/useDetailPanel";
import { useGridInputs } from "./admin/useGridInputs";
import { useRemovals } from "./admin/useRemovals";
import { makeSaveEdit } from "./admin/makeSaveEdit";
import DashboardTabs from "./admin/DashboardTabs";
import StaleQuestionPopup from "./admin/StaleQuestionPopup";
import { takeApplied, takeStored } from "./admin/questionCopies";
import CorpusSignals from "./admin/CorpusSignals";
import TrendingSuggestions from "./admin/TrendingSuggestions";
import type {
  ClassicQuestion,
  KnowledgeQuestion,
  Question
} from "./questionTypes";

const MODES = ["Classic", "Knowledge"];

// A popup left open would act on a question of the type being left.
const closePopups = (
  inputs: ReturnType<typeof useGridInputs>,
  removals: ReturnType<typeof useRemovals>
) => {
  inputs.setPendingApprovalId(null);
  removals.setReasonFor(null);
};

/** The title, with the ways to the other screens staff write in. */
const DashboardHeader = () => (
  <div className="admin-title-row">
    <h2 className="admin-header">Admin Question Approval Dashboard</h2>
    <Link className="meme-link memes-link" to="/question-request/memes">
      Memes
    </Link>
    <Link className="meme-link memes-link" to="/question-request/prompts">
      Prompts
    </Link>
  </div>
);

/** What a moderator works with. It lives above the tabs, so changing tab loses none of it. */
const useModeration = () => {
  const dispatch = useDispatch();
  const toast = (errorMessage: string, success = false) =>
    dispatch(setError({ errorMessage, success }));

  const username = useSelector((state: RootState) => state.user.username);
  const [currentMode, setCurrentMode] = useState<string>("Classic");
  const [showRejected, setShowRejected] = useState(false);
  const queue = useQuestionQueue<ClassicQuestion, KnowledgeQuestion>(
    currentMode,
    showRejected
  );
  const search = useQuestionSearch(toast);
  const inputs = useGridInputs();
  const panel = useDetailPanel();
  // The question whose save or approval was refused because it had changed.
  const [stale, setStale] = useState<string | null>(null);
  const copies = { queue, search, panel, inputs };
  const onRefused = (error: unknown, question: Question) => {
    const taken = takeStored(copies, error, question);
    if (taken) setStale(question._id);
    return taken;
  };
  const saveEdit = makeSaveEdit({ ...copies, toast, username, onRefused });
  const { sendApproval, handleApprove } = makeApproval({
    currentMode,
    queue,
    inputs,
    closeDetailOf: panel.closeDetailOf,
    toast,
    onRefused
  });
  const removals = useRemovals({ currentMode, queue, search, panel, toast });

  return {
    toast,
    currentMode,
    setCurrentMode,
    showRejected,
    setShowRejected,
    queue,
    search,
    inputs,
    panel,
    stale,
    setStale,
    saveEdit,
    sendApproval,
    handleApprove,
    removals
  };
};

/** Shows or leaves out the waiting submissions the AI screen rejected. */
const RejectedToggle: React.FC<{
  on: boolean;
  onChange: (on: boolean) => void;
}> = ({ on, onChange }) => (
  <div className="screen-filter corpus-format">
    <button type="button" aria-pressed={on} onClick={() => onChange(!on)}>
      {on && <span aria-hidden="true">✓</span>}
      Show rejected by screen
    </button>
  </div>
);

/** The search, the opened question and the queue of waiting questions. */
const Questions: React.FC<ReturnType<typeof useModeration>> = ({
  toast,
  currentMode,
  setCurrentMode,
  showRejected,
  setShowRejected,
  queue,
  search,
  inputs,
  panel,
  stale,
  setStale,
  saveEdit,
  sendApproval,
  handleApprove,
  removals
}) => (
  <>
    <SearchPanel
      modes={MODES}
      mode={search.mode}
      onMode={search.selectMode}
      query={search.query}
      onQuery={(text) => {
        panel.close();
        search.search(text);
      }}
      isSearching={search.isSearching}
      results={search.results}
      onOpen={panel.openOrClose}
    />

    <QuestionDetails
      panel={panel}
      queue={queue}
      removals={removals}
      onSave={saveEdit}
    />
    {stale && (
      <StaleQuestionPopup
        onReload={
          // Leaving edit mode drops the draft; the panel already holds the stored version.
          panel.editModeQuestionId === stale
            ? () => panel.setEditModeQuestionId(null)
            : undefined
        }
        onClose={() => setStale(null)}
      />
    )}

    <div className="unapproved-questions">
      <DecisionPopups
        inputs={inputs}
        removals={removals}
        busyIds={queue.busyIds}
        sendApproval={sendApproval}
        toast={toast}
      />
      <h3>Unapproved Community Questions</h3>
      <QueueFilters
        modes={MODES}
        current={currentMode}
        setCurrentMode={setCurrentMode}
        closePopups={closePopups}
        inputs={inputs}
        removals={removals}
        showRejected={showRejected}
        setShowRejected={setShowRejected}
      />
      <QuestionGrid
        mode={currentMode}
        queue={queue}
        inputs={inputs}
        onApprove={handleApprove}
        onOpen={panel.openOrClose}
        {...queueActions({ queue, removals, toast })}
      />
    </div>
  </>
);

/** The queue's filters: the mode and whether refused submissions are listed too. */
const QueueFilters: React.FC<{
  modes: string[];
  current: string;
  setCurrentMode: (mode: string) => void;
  closePopups: (
    inputs: ReturnType<typeof useGridInputs>,
    removals: ReturnType<typeof useRemovals>
  ) => void;
  inputs: ReturnType<typeof useGridInputs>;
  removals: ReturnType<typeof useRemovals>;
  showRejected: boolean;
  setShowRejected: (on: boolean) => void;
}> = ({
  modes,
  current,
  setCurrentMode,
  closePopups,
  inputs,
  removals,
  showRejected,
  setShowRejected
}) => (
  <div className="queue-filters">
    <ModeButtons
      modes={modes}
      current={current}
      onSelect={(mode) => {
        closePopups(inputs, removals);
        setCurrentMode(mode);
      }}
    />
    <RejectedToggle
      on={showRejected}
      onChange={(on) => {
        closePopups(inputs, removals);
        setShowRejected(on);
      }}
    />
  </div>
);

const AdminApprovalDashboard: React.FC = () => {
  const role = useSelector((state: RootState) => state.user.role);
  const moderation = useModeration();
  const [tab, setTab] = useState("questions");

  const editSignalQuestion = (question: Question) => {
    setTab("questions");
    moderation.panel.show(question);
    // The button that was pressed leaves with its tab.
    document.getElementById("tab-questions")?.focus();
  };

  const TABS = [
    {
      id: "questions",
      label: "Questions",
      element: <Questions {...moderation} />,
      // An editor's unsaved text lives in here.
      keepMounted: true
    },
    {
      id: "signals",
      label: "Play signals",
      element: (
        <CorpusSignals
          onEdit={editSignalQuestion}
          onApplied={(signal) => takeApplied(moderation, signal)}
        />
      )
    },
    { id: "trending", label: "Trending", element: <TrendingSuggestions /> }
  ];

  return isStaffRole(role) ? (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <div className="admin-approval-dashboard phone-page phone-card">
        <DashboardHeader />
        <DashboardTabs tabs={TABS} selected={tab} onSelect={setTab} />
      </div>
    </motion.div>
  ) : (
    <NoAccess />
  );
};

export default AdminApprovalDashboard;
