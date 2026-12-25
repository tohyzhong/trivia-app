import { useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { useRequestAction } from "../../hooks/useRequestAction";

// The number fields hold text so they can be emptied; "" and 2.5 are not whole numbers.
export const isWholeNumber = (text: string, min: number, max: number) =>
  text.trim() !== "" &&
  Number.isInteger(Number(text)) &&
  Number(text) >= min &&
  Number(text) <= max;

export const difficultyError = (text: string) => {
  if (text.trim() === "" || !Number.isInteger(Number(text)))
    return "Difficulty must be a whole number.";
  return isWholeNumber(text, 1, 5)
    ? null
    : "Difficulty must be between 1 and 5.";
};

/**
 * Sends a question request: a validation message is shown instead when there is one, as a toast
 * and as `problem` for the page (a screen reader announces it there).
 * `submit` resolves true when the server accepted the question.
 */
export const useSubmitQuestion = (path: string) => {
  const dispatch = useDispatch();
  const { busy, send } = useRequestAction();
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (validationError: string | null, body: unknown) => {
    setProblem(validationError);
    if (validationError) {
      dispatch(setError({ errorMessage: validationError, success: false }));
      return false;
    }
    return send(path, {
      method: "POST",
      body,
      success: "Question submitted!",
      fallback:
        "An error occurred while submitting your question. Please try again later."
    });
  };

  return { busy, problem, setProblem, submit };
};
