import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import type { Socket } from "socket.io-client";
import { RootState } from "../redux/store";
import { clearLobby, setCurrency, setStatusRedux } from "../redux/lobbySlice";
import { setError } from "../redux/errorSlice";
import { useSocket } from "../context/useSocket";
import { ensureCsrfToken } from "../utils/api";
import { useConnection, useResync } from "./useLobbyConnection";
import type {
  ChatMessage,
  GameSetting,
  GameState,
  OwnSelection
} from "../types/lobby";

type Players = Record<string, Record<string, boolean | string>>;
// Arrives as an ISO string; the quiz screen wraps it in `new Date(...)`.
type ServerTime = Date;

interface ResyncReply {
  // The lobby the answer is for: null when the player is in none.
  lobbyId?: string | null;
  // "waiting" or "in-progress": null when the player is in no lobby.
  status?: string | null;
  gameState?: GameState | null;
  ownSelection?: OwnSelection | null;
  squadChat?: ChatMessage[];
  serverNow?: ServerTime;
  // The roster and the settings: sent only when the player is in a lobby.
  players?: Players;
  host?: string;
  gameSettings?: GameSetting;
  joinRequests?: Players;
  retryAfter?: number;
  error?: string;
}

interface LobbyData {
  // The lobby the details belong to: the screen is not ready for any other.
  loadedFor: string | null;
  users: Players;
  host: string;
  gameType: string;
  gameSettings: GameSetting;
  // What a player types to join; a lobby stored before room codes has none.
  code?: string;
  chat: ChatMessage[];
  // The player's own team's lines, in a teams match.
  squadChat: ChatMessage[];
  joinRequests: Players;
  gameState: GameState;
  ownSelection: OwnSelection | null;
  serverNow: ServerTime;
  status: string;
}

const emptyLobby: LobbyData = {
  loadedFor: null,
  users: null,
  host: "",
  gameType: "",
  gameSettings: null,
  chat: null,
  squadChat: [],
  joinRequests: null,
  gameState: null,
  ownSelection: null,
  serverNow: null,
  status: ""
};

type Change = Partial<LobbyData> | ((lobby: LobbyData) => Partial<LobbyData>);

/** The lobby's details, and the one way to change them: a state is applied only if it is newer. */
function useLobbyData() {
  const dispatch = useDispatch();
  const [lobby, setLobby] = useState(emptyLobby);
  const appliedV = useRef(-Infinity);
  // The lobby on screen, readable from a socket callback.
  const shown = useRef<string | null>(null);

  const change = useCallback((next: Change) => {
    if (typeof next !== "function" && "loadedFor" in next) {
      shown.current = next.loadedFor;
    }
    setLobby((current) => ({
      ...current,
      ...(typeof next === "function" ? next(current) : next)
    }));
  }, []);

  /** Applies a state unless its counter is not newer than the applied one. */
  const applyState = useCallback(
    (next?: GameState | null) => {
      if (!next) return false;
      if (typeof next.v === "number") {
        if (next.v <= appliedV.current) return false;
        appliedV.current = next.v;
      }
      change({ gameState: next });
      return true;
    },
    [change]
  );

  /** Shows whether the lobby is waiting or in a match, here and in the store. */
  const applyStatus = useCallback(
    (status: string) => {
      change({ status });
      dispatch(setStatusRedux(status));
      // A lobby back in waiting starts the next game with no pick and no team lines.
      if (status === "waiting") change({ ownSelection: null, squadChat: [] });
    },
    [change, dispatch]
  );

  /** Applies a snapshot unless it is older than what is on screen; the same state is current. */
  const applySnapshot = useCallback(
    (reply: ResyncReply) => {
      const { v } = reply.gameState ?? {};
      if (typeof v === "number" && v < appliedV.current) return;
      applyState(reply.gameState);
      change({
        ownSelection: reply.ownSelection ?? null,
        squadChat: reply.squadChat ?? []
      });
      // Who is ready or gone, and what was set, may have changed while the connection was down.
      // shortcut: the roster has no version of its own, so a change in the instant of a reconnect
      // can be overwritten until the next broadcast; add a counter if that is ever seen.
      const { players: users, host, gameSettings, joinRequests } = reply;
      if (users) change({ users, host, gameSettings, joinRequests });
      if (reply.serverNow) change({ serverNow: reply.serverNow });
      // The change of status may be the one the player missed while the connection was down.
      if (reply.status) applyStatus(reply.status);
    },
    [applyState, applyStatus, change]
  );

  const forgetStates = useCallback(() => {
    appliedV.current = -Infinity;
    shown.current = null;
  }, []);

  /** Whether an answer naming `lobbyId` means the player is no longer in the lobby on screen. */
  const hasLeft = useCallback(
    (lobbyId?: string | null) =>
      Boolean(shown.current) && lobbyId !== shown.current,
    []
  );

  return {
    lobby,
    hasLeft,
    change,
    applyState,
    applyStatus,
    applySnapshot,
    forgetStates
  };
}

type LobbyStore = ReturnType<typeof useLobbyData>;

/** The socket events that keep the lobby's details current. */
function useLobbyEvents(
  socket: Socket | null,
  { change, applyState, applyStatus }: LobbyStore
) {
  const dispatch = useDispatch();

  useEffect(() => {
    if (!socket) return;
    const listeners: [string, (data: never) => void][] = [
      [
        "updateState",
        (data: { gameState?: GameState; serverNow?: ServerTime }) => {
          if (data.gameState && !applyState(data.gameState)) return;
          if (data.serverNow) change({ serverNow: data.serverNow });
        }
      ],
      ["updateStatus", (data: { status: string }) => applyStatus(data.status)],
      [
        "updateChat",
        (data: { chatMessage?: ChatMessage; chatMessages?: ChatMessage[] }) =>
          // A chat line arrives alone; other lobby events still carry the full history.
          change((current) => ({
            chat: data.chatMessage
              ? [...(current.chat ?? []), data.chatMessage]
              : data.chatMessages
          }))
      ],
      [
        "updateSquadChat",
        (data: { chatMessage: ChatMessage }) =>
          change((current) => ({
            squadChat: [...current.squadChat, data.chatMessage]
          }))
      ],
      [
        "updateSettings",
        (data: { gameSettings: GameSetting }) =>
          change({ gameSettings: data.gameSettings })
      ],
      [
        "updateUsers",
        (data: { players: Players; host: string }) =>
          change({ users: data.players, host: data.host })
      ],
      ["updateJoinRequests", (data: Players) => change({ joinRequests: data })],
      ["updateCurrency", (data: number) => dispatch(setCurrency(data))]
    ];
    listeners.forEach(([event, handler]) => socket.on(event, handler));
    return () => {
      listeners.forEach(([event, handler]) => socket.off(event, handler));
    };
  }, [socket, change, applyState, applyStatus, dispatch]);
}

/** Fetches the lobby's details once the lobby and the player are known. */
function useLobbyDetails(
  lobbyId: string | undefined,
  { change, applyState, forgetStates }: LobbyStore
) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const loggedInUser = useSelector((state: RootState) => state.user.username);

  useEffect(() => {
    if (!lobbyId || !loggedInUser) return;
    let cancelled = false;
    forgetStates();

    const leave = (message: string) => {
      dispatch(clearLobby());
      dispatch(setError({ errorMessage: message, success: false }));
      navigate("/");
    };
    (async () => {
      try {
        const csrf = await ensureCsrfToken();
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/api/lobby/connect/${encodeURIComponent(lobbyId)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(csrf && { "x-csrf-token": csrf })
            },
            credentials: "include",
            body: JSON.stringify({ player: loggedInUser })
          }
        );
        const data = await response.json();
        if (cancelled) return;
        if (!response.ok) return leave(data.message || "");

        const details = data.lobbyDetails;
        dispatch(setStatusRedux(details.status));
        // The pick belongs to the state it arrived with: only a state that is applied brings it.
        const applied = applyState(details.gameState);
        change({
          status: details.status,
          users: details.players,
          host: details.host,
          joinRequests: details.joinRequests,
          gameType: details.gameType,
          gameSettings: details.gameSettings,
          code: details.code,
          chat: details.chatMessages,
          squadChat: details.squadChat ?? [],
          serverNow: data.serverNow,
          ...(applied && {
            ownSelection: details.gameState.ownSelection ?? null
          }),
          loadedFor: lobbyId
        });
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        leave(
          "Error fetching lobby details. Contact support if you believe this is an error."
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    lobbyId,
    loggedInUser,
    change,
    applyState,
    forgetStates,
    dispatch,
    navigate
  ]);
}

/**
 * The player's live view of one lobby: the lobby details, the socket events that keep them
 * current, and the connection that carries them. `ready` is true once the lobby has loaded and the
 * server has answered for the current connection.
 */
export function useLobbySession(lobbyId: string | undefined) {
  const socket = useSocket();
  const { connection, retry } = useConnection(socket);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const store = useLobbyData();
  const { hasLeft, applySnapshot } = store;
  // An answer naming no lobby, or another one, means the player is no longer in the one on screen
  // (kicked, or the lobby is gone, while the connection was down).
  const onSnapshot = useCallback(
    (reply: ResyncReply) => {
      if (hasLeft(reply.lobbyId)) {
        dispatch(clearLobby());
        navigate("/play");
        return;
      }
      applySnapshot(reply);
    },
    [hasLeft, applySnapshot, dispatch, navigate]
  );
  const synced = useResync(socket, onSnapshot);
  useLobbyEvents(socket, store);
  useLobbyDetails(lobbyId, store);
  const { lobby } = store;

  const profilePictures = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(lobby.users ?? {}).map(([name, player]) => [
          name,
          String(player.profilePicture || "")
        ])
      ),
    [lobby.users]
  );
  // The player's own pick and team lines ride with the state the quiz screen is given.
  const gameState = useMemo(
    () =>
      lobby.gameState && {
        ...lobby.gameState,
        ownSelection: lobby.ownSelection ?? undefined,
        squadChat: lobby.squadChat
      },
    [lobby.gameState, lobby.ownSelection, lobby.squadChat]
  );

  return {
    ...lobby,
    gameState,
    profilePictures,
    connection,
    retry,
    ready: lobby.loadedFor === lobbyId && synced && connection === "connected"
  };
}
