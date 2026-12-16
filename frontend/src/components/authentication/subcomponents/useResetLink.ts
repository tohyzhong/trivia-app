import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import { api, ApiError } from "../../../utils/api";

/** Checks the token of a mailed reset link; gives the account's email once the server accepts it. */
export const useResetLink = (token: string | null): string | null => {
  const dispatch = useDispatch();
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);

  useEffect(() => {
    const verifyToken = async () => {
      try {
        const data = await api<{ email: string }>("/api/auth/verifyreset", {
          method: "POST",
          body: { token },
          fallback: "Invalid or expired token"
        });
        setVerifiedEmail(data.email);
      } catch (error) {
        // Status 0: no answer came, so the link was never judged.
        const unchecked = error instanceof ApiError && error.status === 0;
        dispatch(
          setError({
            errorMessage: unchecked
              ? "Could not check your reset link. Check your connection and try again."
              : (error as Error).message,
            success: false
          })
        );
      }
    };
    if (token) verifyToken();
  }, [token, dispatch]);

  return verifiedEmail;
};
