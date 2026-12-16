import React from "react";
import ManualCategoryPopup from "./ManualCategoryPopup";
import ReasonPopup from "./ReasonPopup";
import type { Queue, Toast } from "./moderationTypes";
import { withKey, type useGridInputs } from "./useGridInputs";
import type { useRemovals } from "./useRemovals";

interface DecisionPopupsProps {
  inputs: ReturnType<typeof useGridInputs>;
  removals: ReturnType<typeof useRemovals>;
  busyIds: Queue["busyIds"];
  sendApproval: (questionId: string, category: string) => void;
  toast: Toast;
}

/** What a decision still needs before it is sent: a typed category, or a reason. */
const DecisionPopups: React.FC<DecisionPopupsProps> = ({
  inputs,
  removals,
  busyIds,
  sendApproval,
  toast
}) => {
  const { pendingApprovalId, setPendingApprovalId } = inputs;
  const { reasonFor, setReasonFor } = removals;
  const manualCategory = pendingApprovalId
    ? (inputs.manualCategories[pendingApprovalId] ?? "")
    : "";

  return (
    <>
      {pendingApprovalId && (
        <ManualCategoryPopup
          value={manualCategory}
          onChange={(text) =>
            inputs.setManualCategories(withKey(pendingApprovalId, text))
          }
          busy={busyIds.has(pendingApprovalId)}
          onApprove={() => {
            const value = manualCategory.trim();
            if (!value) return toast("Please enter a category.");
            setPendingApprovalId(null);
            sendApproval(pendingApprovalId, value);
          }}
          onCancel={() => setPendingApprovalId(null)}
        />
      )}
      {reasonFor && (
        <ReasonPopup
          key={`${reasonFor.action}-${reasonFor.id}`}
          title={
            reasonFor.action === "reject"
              ? "Reason for Rejection"
              : "Reason for Deletion"
          }
          confirmLabel={reasonFor.action === "reject" ? "Reject" : "Delete"}
          confirmTestId={`${reasonFor.action}-button`}
          busy={busyIds.has(reasonFor.id)}
          onConfirm={(reason) => {
            if (reasonFor.action === "reject")
              removals.sendRejection(reasonFor.id, reasonFor.type, reason);
            else removals.sendDeletion(reasonFor.question, reason);
            setReasonFor(null);
          }}
          onCancel={() => setReasonFor(null)}
        />
      )}
    </>
  );
};

export default DecisionPopups;
