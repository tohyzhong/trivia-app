import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { setError } from "../../../redux/errorSlice";
import { api } from "../../../utils/api";
import ActionButton from "../../ActionButton";
import { useAskForAccount } from "../../../hooks/useAskForAccount";
import { useIsGuest } from "../../../hooks/useIsGuest";
import { playClickSound } from "../../../utils/soundManager";
import "../../../styles/room-code.css";

const CODE_LENGTH = 6;
// Everything outside the server's room-code alphabet: no 0 or O, 1, I or L.
const NOT_IN_CODE = /[^2-9A-HJKMNP-Z]/gi;

/** A guest cannot join a lobby: the box says why and offers sign-up, as the Multiplayer card does. */
const LockedJoin: React.FC = () => {
  const askForAccount = useAskForAccount();

  return (
    <div className="join-code">
      <div className="join-code-text">
        <h2>Join with code</h2>
        <p>Joining a lobby needs an account.</p>
      </div>
      <button
        type="button"
        className="mode-play-button"
        onClick={() => {
          playClickSound();
          askForAccount("Create a free account to join a lobby.");
        }}
      >
        {"Sign\u00a0up"}
      </button>
    </div>
  );
};

/** The play page's box for a room code: it finds the lobby, and the invite link's page asks to join. */
const JoinForm: React.FC = () => {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const join = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const { lobbyId } = await api<{ lobbyId: string }>(
        `/api/lobby/code/${encodeURIComponent(code)}`,
        { fallback: "Could not look up the code." }
      );
      navigate(`/play/join/${lobbyId}`);
    } catch (err) {
      dispatch(setError({ errorMessage: err.message, success: false }));
      setBusy(false);
    }
  };

  return (
    <form className="join-code" onSubmit={join}>
      <div className="join-code-text">
        <h2 id="join-code-title">Join with code</h2>
        <p id="join-code-hint">6 letters and numbers. Ask the host.</p>
      </div>
      <div className="join-code-controls">
        <input
          aria-labelledby="join-code-title"
          aria-describedby="join-code-hint"
          value={code}
          // A code read out or pasted may come with spaces or dashes.
          onChange={(event) =>
            setCode(
              event.target.value
                .replace(NOT_IN_CODE, "")
                .slice(0, CODE_LENGTH)
                .toUpperCase()
            )
          }
          required
          pattern={`.{${CODE_LENGTH}}`}
          title={`${CODE_LENGTH} letters and numbers`}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
        />
        <ActionButton type="submit" variant="primary" busy={busy}>
          Join
        </ActionButton>
      </div>
    </form>
  );
};

const JoinWithCode: React.FC = () =>
  useIsGuest() ? <LockedJoin /> : <JoinForm />;

export default JoinWithCode;
