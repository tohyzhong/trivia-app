import { useDispatch } from "react-redux";
import { setError } from "../redux/errorSlice";

/** Returns what a failed request is passed to: it shows the error's message in the error popup. */
export function useReportError() {
  const dispatch = useDispatch();
  return (error: Error) =>
    dispatch(setError({ errorMessage: error.message, success: false }));
}
