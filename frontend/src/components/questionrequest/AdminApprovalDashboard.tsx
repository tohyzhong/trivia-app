import React, { useState, useEffect } from "react";
import "../../styles/adminapprovaldashboard.css";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import NoAccess from "../noaccess/NoAccess";
import { motion } from "framer-motion";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { setError } from "../../redux/errorSlice";
import { useQuestionQueue } from "./admin/useQuestionQueue";
import { useQuestionSearch } from "./admin/useQuestionSearch";
import { useGridInputs } from "./admin/useGridInputs";
import { makeApproval } from "./admin/makeApproval";
import SearchPanel from "./admin/SearchPanel";
import ModeButtons from "./admin/ModeButtons";
import QuestionGrid from "./admin/QuestionGrid";
import ManualCategoryPopup from "./admin/ManualCategoryPopup";
import ReasonPopup from "./admin/ReasonPopup";
import { api, ApiError } from "../../utils/api";

import type { ClassicQuestion, KnowledgeQuestion } from "./questionTypes";

// What the server said about a refused call; `fallback` for a failure that is not the API's.
const failureOf = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;

const AdminApprovalDashboard: React.FC = () => {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.user);
  const role = user.role;

  const availableModes = ["Classic", "Knowledge"];
  const [currentMode, setCurrentMode] = useState<string>("Classic");
  const queue = useQuestionQueue<ClassicQuestion, KnowledgeQuestion>(
    currentMode
  );
  const {
    classicQuestions,
    knowledgeQuestions,
    setClassicQuestions,
    setKnowledgeQuestions,
    removeQuestion,
    categories
  } = queue;
  const toast = (errorMessage: string, success = false) =>
    dispatch(setError({ errorMessage, success }));
  const search = useQuestionSearch(toast);
  const searchMode = search.mode;
  const inputs = useGridInputs();
  const {
    selectedCategories,
    manualCategories,
    setSelectedCategories,
    setManualCategories
  } = inputs;
  const [pendingRejectId, setPendingRejectId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [updatingIds, setUpdatingIds] = useState<{ [key: string]: boolean }>(
    {}
  );
  const [deletingIds, setDeletingIds] = useState<{ [key: string]: boolean }>(
    {}
  );
  const [selectedQuestion, setSelectedQuestion] = useState<
    ClassicQuestion | KnowledgeQuestion | null
  >(null);
  const [editModeQuestionId, setEditModeQuestionId] = useState<string | null>(
    null
  );
  const [editedQuestionData, setEditedQuestionData] = useState<
    Partial<ClassicQuestion | KnowledgeQuestion>
  >({});
  const [isValidImage, setIsValidImage] = useState<boolean | null>(null);

  useEffect(() => {
    setIsValidImage(null);
    if (
      !editedQuestionData ||
      !editedQuestionData?.question ||
      !editedQuestionData?.question?.trim()
    ) {
      setIsValidImage(null);
      return;
    }

    const img = new Image();
    img.onload = () => setIsValidImage(true);
    img.onerror = () => setIsValidImage(false);
    img.src = editedQuestionData.question;
  }, [editedQuestionData.question]);

  const handleSaveEdit = async (questionId: string) => {
    const mode = selectedQuestion?.type === "classic" ? "classic" : "knowledge";
    const category =
      selectedCategories[questionId] === "Other"
        ? manualCategories[questionId]?.trim()
        : selectedCategories[questionId];

    if (editedQuestionData.question === "") {
      dispatch(
        setError({
          errorMessage: "Question is required.",
          success: false
        })
      );
      return;
    }

    if (mode === "classic") {
      if (!category) {
        dispatch(
          setError({
            errorMessage: "Please select a category.",
            success: false
          })
        );
        return;
      }

      if ((editedQuestionData as ClassicQuestion).explanation === "") {
        dispatch(
          setError({
            errorMessage: "Explanation is required for classic questions.",
            success: false
          })
        );
        return;
      }

      const correctOption = editedQuestionData.correctOption as number;
      if (!isFinite(correctOption)) {
        dispatch(
          setError({
            errorMessage: "Please select a correct option.",
            success: false
          })
        );
        return;
      }

      if (correctOption > 4 || correctOption < 1) {
        dispatch(
          setError({
            errorMessage: "Correct option must be between 1 and 4.",
            success: false
          })
        );
        return;
      }

      if (
        editedQuestionData.difficulty > 5 ||
        editedQuestionData.difficulty < 1
      ) {
        dispatch(
          setError({
            errorMessage: "Difficulty must be between 1 and 5.",
            success: false
          })
        );
        return;
      }
    }

    if (mode === "knowledge") {
      if (!editedQuestionData.question.trim()) {
        dispatch(
          setError({
            errorMessage: "Question is required.",
            success: false
          })
        );
        return;
      }

      if (!(editedQuestionData.correctOption as string).trim()) {
        dispatch(
          setError({
            errorMessage: "Correct answer is required.",
            success: false
          })
        );
        return;
      }

      if (
        editedQuestionData.difficulty < 1 ||
        editedQuestionData.difficulty > 5
      ) {
        dispatch(
          setError({
            errorMessage: "Difficulty must be between 1 and 5.",
            success: false
          })
        );
        return;
      }

      if (!isValidImage) {
        dispatch(
          setError({
            errorMessage: "Please provide a valid image.",
            success: false
          })
        );
        return;
      }
    }

    try {
      setUpdatingIds((prev) => ({ ...prev, [questionId]: true }));
      await api(`/api/questions/update-${mode}/${questionId}`, {
        method: "PUT",
        body: {
          ...selectedQuestion,
          ...editedQuestionData,
          ...(mode === "classic" ? { category } : {})
        },
        fallback: "Failed to save."
      });

      if (
        selectedQuestion.approved === undefined ||
        selectedQuestion.approved
      ) {
        // Modify in Search
        search.replace({
          ...selectedQuestion,
          ...editedQuestionData,
          ...(mode === "classic" ? { category } : {})
        } as ClassicQuestion);
      } else {
        // Modify in Unapproved Questions
        if (selectedQuestion.type === "classic") {
          setClassicQuestions((prev) =>
            prev.map((q) =>
              q._id === questionId
                ? {
                    ...(selectedQuestion as ClassicQuestion),
                    ...(editedQuestionData as ClassicQuestion),
                    category
                  }
                : q
            )
          );
        } else {
          setKnowledgeQuestions((prev) =>
            prev.map((q) =>
              q._id === questionId
                ? {
                    ...(selectedQuestion as KnowledgeQuestion),
                    ...(editedQuestionData as KnowledgeQuestion)
                  }
                : q
            )
          );
        }
      }

      // Modify in Preview
      setSelectedQuestion((current) =>
        current?._id === questionId
          ? ({
              ...selectedQuestion,
              ...editedQuestionData,
              ...(mode === "classic" ? { category } : {})
            } as ClassicQuestion | KnowledgeQuestion)
          : current
      );

      dispatch(
        setError({ errorMessage: "Saved successfully!", success: true })
      );
      setEditModeQuestionId(null);
      setEditedQuestionData({});
    } catch (err) {
      dispatch(
        setError({
          errorMessage: failureOf(err, "Failed to save."),
          success: false
        })
      );
    } finally {
      setUpdatingIds((prev) => {
        const updated = { ...prev };
        delete updated[questionId];
        return updated;
      });
    }
  };

  const handleDelete = (questionId: string) => {
    setPendingDeleteId(questionId);
  };

  const sendDeletion = async (questionId: string, deleteReason: string) => {
    setDeletingIds((prev) => ({ ...prev, [questionId]: true }));
    const mode = selectedQuestion?.type === "classic" ? "classic" : "knowledge";

    try {
      await api(`/api/questions/delete-${mode}/${questionId}`, {
        method: "DELETE",
        body: { reason: deleteReason },
        fallback: "Delete failed."
      });

      if (
        selectedQuestion.approved === undefined ||
        selectedQuestion.approved
      ) {
        search.remove(questionId);
      } else {
        removeQuestion(
          questionId,
          selectedQuestion.type === "classic" ? "Classic" : "Knowledge"
        );
      }

      dispatch(
        setError({ errorMessage: "Deleted successfully!", success: true })
      );
      setSelectedQuestion((current) =>
        current?._id === questionId ? null : current
      );
    } catch (err) {
      dispatch(
        setError({
          errorMessage: failureOf(err, "Delete failed."),
          success: false
        })
      );
    } finally {
      setDeletingIds((prev) => {
        const updated = { ...prev };
        delete updated[questionId];
        return updated;
      });
    }
  };

  const handleQuestionClick = (
    question: ClassicQuestion | KnowledgeQuestion
  ) => {
    setSelectedQuestion((prevState) =>
      prevState?._id === question._id ? null : question
    );
  };

  const generateQuestionDisplay = () => {
    const isEditing =
      selectedQuestion && editModeQuestionId === selectedQuestion._id;

    if (selectedQuestion?.type === "classic") {
      const q = selectedQuestion;
      const formData = isEditing ? editedQuestionData : q;

      const handleFieldChange = (
        field: string,
        value: string | number | string[]
      ) => {
        setEditedQuestionData((prev) => ({ ...prev, [field]: value }));
      };

      return (
        <div className="question-details-request">
          <h3>Question Details</h3>

          {isEditing ? (
            <>
              <label>
                <strong>Question:</strong>
              </label>
              {(() => {
                const prefixMatch = formData.question.match(
                  /^\[Contributed by [^\]]+\]\s*/
                );
                const prefix = prefixMatch ? prefixMatch[0] : "";
                const editablePart = formData.question.replace(prefix, "");

                return (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {prefix && (
                      <span
                        style={{
                          backgroundColor: "#f0f0f0",
                          padding: "4px 6px",
                          color: "#888",
                          fontStyle: "italic"
                        }}
                      >
                        {prefix}
                      </span>
                    )}
                    <textarea
                      value={editablePart}
                      required={true}
                      onChange={(e) =>
                        handleFieldChange("question", prefix + e.target.value)
                      }
                    />
                  </div>
                );
              })()}

              <label>
                <strong>Category:</strong>
              </label>
              <select
                value={selectedCategories[q._id] || ""}
                onChange={(e) => {
                  const val = e.target.value;
                  handleCategoryChange(q._id, val);
                }}
              >
                <option value="">Select Category</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="Other">Other</option>
              </select>

              {selectedCategories[q._id] === "Other" && (
                <>
                  <input
                    type="text"
                    required={true}
                    placeholder="Please Enter a Category"
                    style={{ marginTop: "10px" }}
                    value={manualCategories[q._id] || ""}
                    onChange={(e) =>
                      setManualCategories((prev) => ({
                        ...prev,
                        [q._id]: e.target.value
                      }))
                    }
                  />
                </>
              )}

              <label>
                <strong>Difficulty (1-5):</strong>
              </label>
              <input
                type="number"
                min={1}
                max={5}
                required={true}
                value={formData.difficulty}
                onChange={(e) =>
                  handleFieldChange("difficulty", Number(e.target.value))
                }
              />

              <label>
                <strong>Options:</strong>
              </label>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px"
                }}
              >
                {(formData as ClassicQuestion).options?.map((opt, idx) => (
                  <input
                    type="text"
                    key={idx}
                    value={opt}
                    required={true}
                    onChange={(e) => {
                      const updatedOptions = [
                        ...(formData as ClassicQuestion).options!
                      ];
                      updatedOptions[idx] = e.target.value;
                      handleFieldChange("options", updatedOptions);
                    }}
                  />
                ))}
              </div>

              <label>
                <strong>Correct Option (1-based index):</strong>
              </label>
              <input
                type="number"
                min={1}
                max={4}
                required={true}
                value={formData.correctOption}
                onChange={(e) =>
                  handleFieldChange("correctOption", Number(e.target.value))
                }
              />

              <label>
                <strong>Explanation:</strong>
              </label>
              <textarea
                value={(formData as ClassicQuestion).explanation || ""}
                required={true}
                onChange={(e) =>
                  handleFieldChange("explanation", e.target.value)
                }
              />

              <div style={{ marginTop: "20px", display: "flex", gap: "10px" }}>
                <button
                  className="approve-button loading-button"
                  onClick={() => handleSaveEdit(q._id)}
                  disabled={!!updatingIds[q._id]}
                >
                  {updatingIds[q._id] ? (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{
                        repeat: Infinity,
                        duration: 1,
                        ease: "linear"
                      }}
                      className="loading-icon-wrapper"
                    >
                      <AiOutlineLoading3Quarters className="loading-icon" />
                    </motion.div>
                  ) : (
                    "Save"
                  )}
                </button>

                <button
                  className="reject-button"
                  onClick={() => {
                    setEditModeQuestionId(null);
                    setEditedQuestionData({});
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <label>
                <strong>Question:</strong>
              </label>{" "}
              {selectedQuestion.question}
              <label>
                <strong>Category:</strong>
              </label>{" "}
              {selectedQuestion.category}
              <label>
                <strong>Difficulty:</strong>
              </label>{" "}
              {selectedQuestion.difficulty}
              <label>
                <strong>Options:</strong>
              </label>
              <ul className="options-list-request">
                {selectedQuestion.options.map(
                  (option: string, index: number) => (
                    <li key={index}>{option}</li>
                  )
                )}
              </ul>
              <label>
                <strong>Correct Option:</strong>{" "}
                {selectedQuestion.options[selectedQuestion.correctOption - 1]}
              </label>
              <label>
                <strong>Explanation:</strong> {selectedQuestion.explanation}
              </label>
              <div style={{ marginTop: "20px", display: "flex", gap: "10px" }}>
                <button
                  className="approve-button"
                  onClick={() => {
                    setEditModeQuestionId(q._id);
                    setEditedQuestionData({ ...q });
                    setSelectedCategories((prev) => ({
                      ...prev,
                      [q._id]: categoryOption(q.category)
                    }));
                  }}
                >
                  ✏️ Edit
                </button>
                <button
                  className="reject-button loading-button"
                  onClick={() => handleDelete(q._id)}
                  disabled={!!deletingIds[q._id]}
                >
                  {deletingIds[q._id] ? (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{
                        repeat: Infinity,
                        duration: 1,
                        ease: "linear"
                      }}
                      className="loading-icon-wrapper"
                    >
                      <AiOutlineLoading3Quarters className="loading-icon" />
                    </motion.div>
                  ) : (
                    "🗑️ Delete"
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      );
    } else {
      const isEditing = editModeQuestionId === selectedQuestion._id;

      return (
        <div key={selectedQuestion._id} className="question-details-request">
          <h3>Question Details</h3>

          {isEditing ? (
            <>
              <label>
                <strong>Image URL: </strong>
              </label>

              <input
                type="text"
                value={editedQuestionData.question ?? ""}
                onChange={(e) =>
                  setEditedQuestionData((prev) => ({
                    ...prev,
                    question: e.target.value
                  }))
                }
              />

              <img
                src={editedQuestionData.question ?? ""}
                alt="Preview"
                style={{
                  display: "block",
                  marginTop: "10px",
                  height: "300px"
                }}
              />

              <label>
                <strong>Difficulty:</strong>
              </label>
              <input
                min={1}
                max={5}
                required={true}
                type="number"
                value={editedQuestionData.difficulty ?? ""}
                onChange={(e) =>
                  setEditedQuestionData(
                    (prev: KnowledgeQuestion) =>
                      ({
                        ...prev,
                        difficulty: parseInt(e.target.value)
                      }) as KnowledgeQuestion
                  )
                }
              />

              <label>
                <strong>Answer: </strong>
              </label>
              <input
                type="text"
                value={editedQuestionData.correctOption ?? ""}
                onChange={(e) =>
                  setEditedQuestionData((prev: KnowledgeQuestion) => ({
                    ...prev,
                    correctOption: e.target.value
                  }))
                }
              />

              <div
                className="action-buttons"
                style={{ display: "flex", gap: "10px", marginTop: "20px" }}
              >
                <button
                  className="approve-button loading-button"
                  onClick={() => handleSaveEdit(editModeQuestionId)}
                  disabled={!!updatingIds[editModeQuestionId]}
                >
                  {updatingIds[editModeQuestionId] ? (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{
                        repeat: Infinity,
                        duration: 1,
                        ease: "linear"
                      }}
                      className="loading-icon-wrapper"
                    >
                      <AiOutlineLoading3Quarters className="loading-icon" />
                    </motion.div>
                  ) : (
                    "Save"
                  )}
                </button>
                <button
                  className="reject-button"
                  onClick={() => setEditModeQuestionId(null)}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <label>
                <strong>Image:</strong>
              </label>
              <img
                src={selectedQuestion.question}
                style={{
                  display: "block",
                  marginTop: "10px",
                  height: "300px"
                }}
              />

              <label>
                <strong>Difficulty:</strong> {selectedQuestion.difficulty}
              </label>

              <label>
                <strong>Answer:</strong> {selectedQuestion.correctOption}
              </label>

              {selectedQuestion.createdBy && (
                <label>
                  <strong>Contributor:</strong> {selectedQuestion.createdBy}
                </label>
              )}

              <div
                className="action-buttons"
                style={{ display: "flex", gap: "10px", marginTop: "20px" }}
              >
                <button
                  className="approve-button"
                  onClick={() => {
                    setEditModeQuestionId(selectedQuestion._id);
                    setEditedQuestionData({
                      question: selectedQuestion.question,
                      difficulty: selectedQuestion.difficulty,
                      correctOption: selectedQuestion.correctOption
                    });
                  }}
                >
                  ✏️ Edit
                </button>
                <button
                  className="reject-button loading-button"
                  onClick={() => handleDelete(selectedQuestion._id)}
                  disabled={!!deletingIds[selectedQuestion._id]}
                >
                  {deletingIds[selectedQuestion._id] ? (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{
                        repeat: Infinity,
                        duration: 1,
                        ease: "linear"
                      }}
                      className="loading-icon-wrapper"
                    >
                      <AiOutlineLoading3Quarters className="loading-icon" />
                    </motion.div>
                  ) : (
                    "🗑️ Delete"
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      );
    }
  };

  // The placeholder "Community" is not a category an admin can approve into.
  const categoryOption = (category?: string) =>
    category && categories.includes(category) ? category : "";

  // After a decision the question is gone: its detail panel must not stay open with Edit/Delete.
  const closeDetailOf = (questionId: string) => {
    setSelectedQuestion((current) =>
      current?._id === questionId ? null : current
    );
    setEditModeQuestionId((current) =>
      current === questionId ? null : current
    );
  };

  const handleCategoryChange = (questionId: string, selectedValue: string) => {
    inputs.setSelectedCategories((prev) => ({
      ...prev,
      [questionId]: selectedValue
    }));
  };

  const { sendApproval, handleApprove } = makeApproval({
    currentMode,
    queue,
    inputs,
    closeDetailOf,
    toast
  });

  const sendRejection = async (questionId: string, reason: string) =>
    queue.runOn(questionId, () => rejectQuestion(questionId, reason));

  const rejectQuestion = async (questionId: string, reason: string) => {
    try {
      await api(
        `/api/questions/reject-${currentMode.toLowerCase()}/${questionId}`,
        {
          method: "DELETE",
          body: { reason },
          fallback: "Failed to reject question. Please try again."
        }
      );

      removeQuestion(questionId);
      closeDetailOf(questionId);
      dispatch(
        setError({
          errorMessage: "Question rejected successfully.",
          success: true
        })
      );
    } catch (error) {
      dispatch(
        setError({
          errorMessage: failureOf(
            error,
            "Failed to reject question. Please try again."
          ),
          success: false
        })
      );
    }
  };

  return role.includes("admin") ? (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="admin-approval-dashboard">
        <h2 className="admin-header">Admin Question Approval Dashboard</h2>
        <SearchPanel
          modes={availableModes}
          mode={search.mode}
          onMode={search.selectMode}
          query={search.query}
          onQuery={(text) => {
            setSelectedQuestion(null);
            search.search(text);
          }}
          isSearching={search.isSearching}
          results={search.results}
          onOpen={handleQuestionClick}
        />

        {selectedQuestion && generateQuestionDisplay()}

        <div className="unapproved-questions">
          {inputs.pendingApprovalId && (
            <ManualCategoryPopup
              value={manualCategories[inputs.pendingApprovalId] ?? ""}
              onChange={(text) =>
                setManualCategories((prev) => ({
                  ...prev,
                  [inputs.pendingApprovalId]: text
                }))
              }
              busy={queue.busyIds.has(inputs.pendingApprovalId)}
              onApprove={() => {
                const id = inputs.pendingApprovalId;
                const value = manualCategories[id]?.trim();
                if (!value) return toast("Please enter a category.");
                inputs.setPendingApprovalId(null);
                sendApproval(id, value);
              }}
              onCancel={() => inputs.setPendingApprovalId(null)}
            />
          )}
          {pendingRejectId && (
            <ReasonPopup
              key={`reject-${pendingRejectId}`}
              title="Reason for Rejection"
              confirmLabel="Reject"
              confirmTestId="reject-button"
              busy={queue.busyIds.has(pendingRejectId)}
              onConfirm={(reason) => {
                sendRejection(pendingRejectId, reason);
                setPendingRejectId(null);
              }}
              onCancel={() => setPendingRejectId(null)}
            />
          )}
          {pendingDeleteId && (
            <ReasonPopup
              key={`delete-${pendingDeleteId}`}
              title="Reason for Deletion"
              confirmLabel="Delete"
              confirmTestId="delete-button"
              busy={!!deletingIds[pendingDeleteId]}
              onConfirm={(reason) => {
                sendDeletion(pendingDeleteId, reason);
                setPendingDeleteId(null);
              }}
              onCancel={() => setPendingDeleteId(null)}
            />
          )}
          <h3>Unapproved Community Questions</h3>
          <ModeButtons
            modes={availableModes}
            current={currentMode}
            onSelect={setCurrentMode}
          />
          <QuestionGrid
            mode={currentMode}
            queue={queue}
            inputs={inputs}
            onApprove={handleApprove}
            onReject={setPendingRejectId}
            onOpen={handleQuestionClick}
          />
        </div>
      </div>
    </motion.div>
  ) : (
    <NoAccess />
  );
};

export default AdminApprovalDashboard;
