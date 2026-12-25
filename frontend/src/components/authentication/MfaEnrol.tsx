import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import "../../styles/loginpage.css";
import { useLinkToken } from "../../hooks/useLinkToken";
import { api } from "../../utils/api";

interface Setup {
  secret: string;
  uri: string;
}

const CopyButton: React.FC<{ text: string; label: string }> = ({
  text,
  label
}) => {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      // A blocked clipboard must not look like a copy: the recovery codes are shown only once.
      setResult("failed");
    }
  };
  return (
    <button
      type="button"
      className="copy-button"
      aria-label={`Copy ${label}`}
      onClick={copy}
    >
      {result === "copied" && "Copied"}
      {result === "failed" && "Copy failed: select the text"}
      {result === null && "Copy"}
    </button>
  );
};

/** The recovery codes, shown once: the server keeps only their hashes. */
const RecoveryCodes: React.FC<{ codes: string[]; onSaved: () => void }> = ({
  codes,
  onSaved
}) => (
  <div className="mfa-panel">
    <h3>Save your recovery codes</h3>
    <p className="notice">
      Each code signs you in once if you lose your authenticator app. They are
      shown only now: store them somewhere safe.
    </p>
    <ul className="mfa-codes">
      {codes.map((recovery) => (
        <li key={recovery}>
          <code>{recovery}</code>
        </li>
      ))}
    </ul>
    <CopyButton text={codes.join("\n")} label="recovery codes" />
    <button type="button" className="submit-button" onClick={onSaved}>
      I have saved them
    </button>
  </div>
);

interface SecretFormProps {
  setup: Setup | null;
  hasLink: boolean;
  error: string;
  /** Set when the link was accepted but the secret could not be fetched: asking again is enough. */
  onRetry: (() => void) | null;
  code: string;
  sending: boolean;
  onCode: (code: string) => void;
  onConfirm: (e: React.FormEvent) => void;
}

/** The secret and its `otpauth://` address as text, and the field for the first code from the app. */
const SecretForm: React.FC<SecretFormProps> = ({
  setup,
  hasLink,
  error,
  onRetry,
  code,
  sending,
  onCode,
  onConfirm
}) => (
  <form onSubmit={onConfirm}>
    <h3>Set up your authenticator app</h3>
    {error && <div className="error">{error}</div>}
    {onRetry && !setup && (
      <button type="button" className="submit-button" onClick={onRetry}>
        Try again
      </button>
    )}
    {!hasLink && !setup && (
      <p className="notice">Open the link in the email we sent you to start.</p>
    )}
    {setup && (
      <>
        <p className="notice">
          Add this account to an authenticator app by typing the secret, or
          paste the address into an app that accepts it. Opening the emailed
          link again replaces this secret.
        </p>
        <p>Secret</p>
        <code className="mfa-secret">{setup.secret}</code>
        <CopyButton text={setup.secret} label="secret" />
        <p>Address</p>
        <code className="mfa-secret">{setup.uri}</code>
        <CopyButton text={setup.uri} label="address" />
        <input
          type="text"
          value={code}
          onChange={(e) => onCode(e.target.value)}
          placeholder="6-digit code from the app"
          autoComplete="one-time-code"
          required
        />
        <button type="submit" className="submit-button" disabled={sending}>
          Confirm
        </button>
      </>
    )}
  </form>
);

/**
 * Where the mailed link lands for a staff account without an authenticator app: it shows the secret
 * to add to one, takes a first code to switch the second factor on, and then shows the recovery
 * codes, once.
 */
const MfaEnrol: React.FC = () => {
  const token = useLinkToken();
  const navigate = useNavigate();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [linked, setLinked] = useState(false);
  const [sending, setSending] = useState(false);
  // The link this page already started on: asking for a secret twice would leave the server holding
  // the one the page does not show, and a different link (a second mail) starts over.
  const startedFor = useRef<string | null>(null);

  // Exchanges the link (once) and fetches the secret; a retry after a failed secret skips the link.
  const begin = async (link: string, exchange: boolean) => {
    setError("");
    try {
      if (exchange) {
        await api("/api/mfa/enrol/link", {
          method: "POST",
          body: { token: link }
        });
        setLinked(true);
      }
      setSetup(await api<Setup>("/api/mfa/enrol", { method: "POST" }));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    if (!token || startedFor.current === token) return;
    startedFor.current = token;
    setSetup(null);
    setLinked(false);
    begin(token, true);
  }, [token]);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError("");
    setSending(true);
    try {
      const done = await api<{ recoveryCodes: string[] }>(
        "/api/mfa/enrol/confirm",
        { method: "POST", body: { code } }
      );
      setRecoveryCodes(done.recoveryCodes);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="login-page">
        <div className="form-container">
          {recoveryCodes ? (
            <RecoveryCodes
              codes={recoveryCodes}
              onSaved={() => navigate("/auth/login")}
            />
          ) : (
            <SecretForm
              setup={setup}
              hasLink={Boolean(token)}
              error={error}
              onRetry={token && linked ? () => begin(token, false) : null}
              code={code}
              sending={sending}
              onCode={setCode}
              onConfirm={confirm}
            />
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default MfaEnrol;
