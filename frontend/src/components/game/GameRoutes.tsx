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
import { setUser } from "../../redux/userSlice";

interface UserLobby {
  lobbyId: string;
  categories: string[];
  currency: number;
  powerups: {
    [key: string]: number;
  };
  status: string;
  chatBan: boolean;
}

// The id in a link is typed by whoever made the link, and the lobby screens put it into API paths:
// one that is not in the server's format (`..%2F..%2Fauth%2Flogout`) never reaches them.
const ServerLobbyId: React.FC<{ show: React.ReactNode }> = ({ show }) => {
  const { lobbyId } = useParams();
  return isLobbyId(lobbyId) ? <>{show}</> : <Navigate to="/play" replace />;
};

const GameRoutes: React.FC = () => {
  const user = useSelector((state: RootState) => state.user);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const location = useLocation();
  const lobby = useSelector((state: RootState) => state.lobby);
  // The path the player's lobby was last looked up for: until the answer, a lobby link is not "not found".
  const [checkedPath, setCheckedPath] = useState<string | null>(null);
  const checking = !lobby.lobbyId && checkedPath !== location.pathname;

  // Runs again when the path changes, so an approval that lands on a lobby path finds the lobby.
  useEffect(() => {
    if (!lobby.lobbyId) {
      let cancelled = false;
      const checkLobby = async () => {
        try {
          const res = await fetch(
            `${import.meta.env.VITE_API_URL}/api/lobby/check`,
            {
              method: "GET",
              credentials: "include"
            }
          );

          const data: UserLobby = await res.json();
          if (cancelled) return;

          if (!res.ok) {
            navigate("/settings");
            return;
          }

          if (data) {
            dispatch(
              setLobby({
                lobbyId: data.lobbyId,
                categories: data.categories,
                currency: data.currency,
                powerups: data.powerups,
                status: data.status
              })
            );

            dispatch(setUser({ ...user, chatBan: data.chatBan }));
          }

          if (data.lobbyId) {
            navigate(`/play/${data.lobbyId}`, { state: location.state });
          }
        } catch (error) {
          // A cancelled or dropped request leaves the lobby as it was; the next visit asks again.
          console.warn("Error fetching lobby:", error);
        } finally {
          if (!cancelled) setCheckedPath(location.pathname);
        }
      };

      checkLobby();
      return () => {
        cancelled = true;
      };
    }
  }, [dispatch, navigate, location.state, location.pathname, lobby.lobbyId]);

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
