import React, { useState } from "react";
import "../../styles/adminapprovaldashboard.css";
import "../../styles/phone-pages.css";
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
import type { ClassicQuestion, KnowledgeQuestion } from "./questionTypes";
import BackLink from "../BackLink";

const MODES = ["Classic", "Knowledge"];

const FADE = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  transition: { duration: 0.3 }
};

// A popup left open would act on a question of the type being left.
const closePopups = (
  inputs: ReturnType<typeof useGridInputs>,
  removals: ReturnType<typeof useRemovals>
) => {
  inputs.setPendingApprovalId(null);
  removals.setReasonFor(null);
};

const AdminApprovalDashboard: React.FC = () => {
  const dispatch = useDispatch();
  const role = useSelector((state: RootState) => state.user.role);
  const toast = (errorMessage: string, success = false) =>
    dispatch(setError({ errorMessage, success }));

  const [currentMode, setCurrentMode] = useState<string>("Classic");
  const queue = useQuestionQueue<ClassicQuestion, KnowledgeQuestion>(
    currentMode
  );
  const search = useQuestionSearch(toast);
  const inputs = useGridInputs();
  const panel = useDetailPanel();
  const saveEdit = makeSaveEdit({ queue, search, panel, inputs, toast });
  const { sendApproval, handleApprove } = makeApproval({
    currentMode,
    queue,
    inputs,
    closeDetailOf: panel.closeDetailOf,
    toast
  });
  const removals = useRemovals({ currentMode, queue, search, panel, toast });

  return isStaffRole(role) ? (
    <motion.div {...FADE}>
      <div className="admin-approval-dashboard phone-page phone-card">
        <BackLink to="/question-request" />
        <h2 className="admin-header">Admin Question Approval Dashboard</h2>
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
        <div className="unapproved-questions">
          <DecisionPopups
            inputs={inputs}
            removals={removals}
            busyIds={queue.busyIds}
            sendApproval={sendApproval}
            toast={toast}
          />
          <h3>Unapproved Community Questions</h3>
          <ModeButtons
            modes={MODES}
            current={currentMode}
            onSelect={(mode) => {
              closePopups(inputs, removals);
              setCurrentMode(mode);
            }}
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
      </div>
    </motion.div>
  ) : (
    <NoAccess />
  );
};

export default AdminApprovalDashboard;
