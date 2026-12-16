import { useDispatch } from "react-redux";
import { api, ApiError } from "../utils/api";
import { setError } from "../redux/errorSlice";
import { useBusy } from "./useBusy";

interface RequestAction<T> {
  method?: string;
  body?: unknown;
  /** Wording when the server gave no message for a failure, and for a server error (5xx), whose own wording is not for players. */
  fallback?: string;
  /** The toast for a success: fixed text, or built from the reply. */
  success: string | ((data: T) => string);
  /** The start of the toast for a failure; the reason follows it. Without it the toast is the reason alone. */
  failure?: string;
}

/**
 * Sends one API request at a time and shows its outcome as a toast. A second `send` while one
 * is running is ignored. `send` resolves true on success and false on a failure or an ignored call.
 */
export const useRequestAction = () => {
  const dispatch = useDispatch();
  const { busy, run } = useBusy();

  const send = async <T = { message?: string } | null>(
    path: string,
    { method, body, fallback, success, failure }: RequestAction<T>
  ) => {
    let ok = false;
    await run(async () => {
      let data: T;
      try {
        data = await api<T>(path, { method, body, fallback });
      } catch (error) {
        // A server error's own wording is not for players.
        const serverError = error instanceof ApiError && error.status >= 500;
        const reason =
          serverError && fallback ? fallback : (error as Error).message;
        dispatch(
          setError({
            errorMessage: failure ? `${failure}: ${reason}` : reason,
            success: false
          })
        );
        return;
      }
      // The request went through: a toast that cannot be built must not read as a failure.
      ok = true;
      const errorMessage =
        typeof success === "function" ? success(data) : success;
      dispatch(setError({ errorMessage, success: true }));
    });
    return ok;
  };

  return { busy, send };
};
