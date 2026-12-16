import { useState } from "react";

/** A copy of a map without one key. */
export const without = <T>(map: Record<string, T>, key: string) => {
  const { [key]: _gone, ...rest } = map;
  return rest;
};

/** A state update that sets one key of a map. */
export const withKey =
  (key: string, value: string) => (map: Record<string, string>) => ({
    ...map,
    [key]: value
  });

/** What the moderator has picked or typed for each waiting question, and has not sent yet. */
export const useGridInputs = () => {
  const [manualCategories, setManualCategories] = useState<
    Record<string, string>
  >({});
  // The difficulty text typed in the grid, per question; kept as text so the box can be emptied.
  const [editedDifficulties, setEditedDifficulties] = useState<
    Record<string, string>
  >({});
  // The moderator's category pick per question; a question without a pick shows its own.
  const [selectedCategories, setSelectedCategories] = useState<
    Record<string, string>
  >({});
  // The question whose manual category is being asked for.
  const [pendingApprovalId, setPendingApprovalId] = useState<string | null>(
    null
  );

  return {
    manualCategories,
    setManualCategories,
    editedDifficulties,
    setEditedDifficulties,
    selectedCategories,
    setSelectedCategories,
    pendingApprovalId,
    setPendingApprovalId
  };
};
