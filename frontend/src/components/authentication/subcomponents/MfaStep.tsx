import React, { useState } from "react";
import ActionButton from "../../ActionButton";
import { api, ApiError } from "../../../utils/api";

/** What a finished sign-in answers with: the account's state. */
export interface SignedInAccount {
  email: string;
  verified: boolean;
  role: string;
  chatBan: boolean;
  gameBan: boolean;
}

interface MfaStepProps {
  onSignedIn: (account: SignedInAccount) => void;
  /** Back to the password form; `reason` is shown there when the step cannot go on. */
  onCancel: (reason?: string) => void;
}

/** The step a staff member takes after the password: a code from the authenticator app, or a recovery code. */
const MfaStep: React.FC<MfaStepProps> = ({ onSignedIn, onCancel }) => {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      onSignedIn(
        await api<SignedInAccount>("/api/mfa/verify", {
          method: "POST",
          body: { code },
          fallback: "Sign-in failed"
        })
      );
    } catch (err) {
      // 403: the step expired, was spent or was replaced, and every retry would say so again.
      if (err instanceof ApiError && err.status === 403)
        return onCancel(err.message);
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error">{error}</div>}
      <p className="notice">
        Enter the 6-digit code from your authenticator app, or one of your
        recovery codes.
      </p>
      <input
        type="text"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Authenticator or recovery code"
        autoComplete="one-time-code"
        autoFocus
        required
      />
      <div className="buttons-container">
        <button
          type="button"
          className="back-button"
          onClick={() => onCancel()}
        >
          Back
        </button>
        <ActionButton type="submit" variant="success" disabled={sending}>
          Verify
        </ActionButton>
      </div>
    </form>
  );
};

export default MfaStep;
