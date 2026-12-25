import React, { useEffect, useState } from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams
} from "react-router-dom";
import { isLobbyId } from "../../utils/lobbyId";
import GameMainpage from "./GameMainpage";
import LobbyHandler from "./LobbyHandler";
import JoinLobbyHandler from "./JoinLobbyHandler";
import LobbyNotFound from "./gamelobby/LobbyNotFound";
import GameLoading from "./gamelobby/GameLoading";
import LobbyBrowser from "./LobbyBrowser";
import { setLobby } from "../../redux/lobbySlice";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { setChatBan } from "../../redux/userSlice";
import { setError } from "../../redux/errorSlice";
import { api, ApiError } from "../../utils/api";

interface UserLobby {
  lobbyId: string;
  categories: string[];
  currency: number;
  powerups: {
    [key: string]: number;
  };
  status: string;
  chatBan: boolean;
  twentyqAvailable: boolean;
}

// The id in a link is typed by whoever made the link, and the lobby screens put it into API paths:
// one that is not in the server's format (`..%2F..%2Fauth%2Flogout`) never reaches them.
const ServerLobbyId: React.FC<{ show: React.ReactNode }> = ({ show }) => {
  const { lobbyId } = useParams();
  return isLobbyId(lobbyId) ? <>{show}</> : <Navigate to="/play" replace />;
};

/**
 * Looks up the player's lobby while they have none, and again when the path changes, so an approval
 * that lands on a lobby path finds the lobby. Returns the path the lookup last answered for: until
 * then, a lobby link is not "not found".
 */
function useLobbyLookup(lobbyId: string | null, pathname: string) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [checkedPath, setCheckedPath] = useState<string | null>(null);

  // Signing out leaves this page mounted for a moment: there is then no lobby to ask about.
  const signedIn = Boolean(
    useSelector((state: RootState) => state.user.username)
  );

  useEffect(() => {
    if (lobbyId || !signedIn) return;
    let cancelled = false;
    const checkLobby = async () => {
      try {
        const data = await api<UserLobby | null>("/api/lobby/check", {
          fallback: "Could not look up your lobby."
        });
        if (cancelled) return;

        if (data) {
          dispatch(
            setLobby({
              lobbyId: data.lobbyId,
              categories: data.categories,
              currency: data.currency,
              powerups: data.powerups,
              status: data.status,
              twentyqAvailable: data.twentyqAvailable
            })
          );

          dispatch(setChatBan(data.chatBan));
        }

        if (data?.lobbyId) {
          navigate(`/play/${data.lobbyId}`);
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError) {
          dispatch(setError({ errorMessage: error.message, success: false }));
          // The server answered a failure: the settings page is where the account can be put right.
          // With no answer at all the player stays, and the next visit asks again.
          if (error.status > 0) navigate("/settings");
        } else {
          console.warn("Error fetching lobby:", error);
        }
      } finally {
        if (!cancelled) setCheckedPath(pathname);
      }
    };

    checkLobby();
    return () => {
      cancelled = true;
    };
  }, [dispatch, navigate, pathname, lobbyId, signedIn]);

  return checkedPath;
}

const GameRoutes: React.FC = () => {
  const location = useLocation();
  const lobby = useSelector((state: RootState) => state.lobby);
  const checkedPath = useLobbyLookup(lobby.lobbyId, location.pathname);
  const checking = !lobby.lobbyId && checkedPath !== location.pathname;

  return (
    <>
      <Routes>
        {lobby.lobbyId && (
          <Route
            path="/:lobbyId"
            element={<ServerLobbyId show={<LobbyHandler />} />}
          />
        )}
        <Route
          path="/join/:lobbyId"
          element={<ServerLobbyId show={<JoinLobbyHandler />} />}
        />
        <Route path="/lobbies" element={<LobbyBrowser />} />
        <Route
          path="/:lobbyId"
          element={
            <ServerLobbyId
              show={checking ? <GameLoading /> : <LobbyNotFound />}
            />
          }
        />
        <Route path="/*" element={<GameMainpage />} />
      </Routes>
    </>
  );
};

export default GameRoutes;
