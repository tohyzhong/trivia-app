import { Routes, Route, useLocation, useNavigate } from "react-router-dom";
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  lazy,
  Suspense
} from "react";
import "./styles/App.css";

import useAuth from "./hooks/useAuth";

import NavigationBar from "./components/navigationbar/NavigationBar";
import ErrorPopup from "./components/authentication/subcomponents/ErrorPopup";

import { useDispatch, useSelector } from "react-redux";
import { RootState } from "./redux/store";
import { useLobbySocketRedirect } from "./hooks/useLobbySocketRedirect";
import { setError } from "./redux/errorSlice";
import { logout } from "./redux/userSlice";
import { useSocket } from "./context/SocketContext";
import { OUTDATED_EVENT, OUTDATED_MESSAGE } from "./utils/clientVersion";

// Wait before connecting again after the server could not check the session.
const SESSION_CHECK_RETRY = 5000;

const HomePage = lazy(() => import("./components/homepage/HomePage"));
const GameRoutes = lazy(() => import("./components/game/GameRoutes"));
const LeaderboardRoutes = lazy(
  () => import("./components/leaderboard/LeaderboardRoutes")
);
const SettingsRoutes = lazy(
  () => import("./components/settingspage/SettingsRoutes")
);
const AboutPage = lazy(() => import("./components/about/AboutPage"));
const Authentication = lazy(
  () => import("./components/authentication/Authentication")
);
const ProfileRoutes = lazy(
  () => import("./components/profilepage/ProfileRoutes")
);
const QuestionRequestRoutes = lazy(
  () => import("./components/questionrequest/QuestionRequestRoutes")
);
const ContactForm = lazy(() => import("./components/contact/ContactForm"));
const NoAccess = lazy(() => import("./components/noaccess/NoAccess"));

function App() {
  const isAuthChecked = useAuth();

  const location = useLocation();
  const navigate = useNavigate();
  const verified = useSelector((state: RootState) => state.user.verified);
  const username = useSelector((state: RootState) => state.user.username);
  const isGameBanned = useSelector((state: RootState) => state.user.gameBan);

  // Error popup
  const error = useSelector((state: RootState) => state.error.errorMessage);
  const isSuccess = useSelector((state: RootState) => state.error.success);
  const timestampKey = useSelector((state: RootState) => state.error.timestamp);

  const authFreeRoutes = [
    "/auth",
    "/about",
    "/settings/verify-action",
    "/contact"
  ];
  const verifiedFreeRoutes = authFreeRoutes.concat(["/settings"]);

  const dispatch = useDispatch();
  useEffect(() => {
    if (
      (verified === false || isGameBanned) &&
      !verifiedFreeRoutes.some((route) =>
        location.pathname.startsWith(route)
      ) &&
      location.pathname !== "/"
    ) {
      dispatch(
        setError({
          errorMessage:
            verified === false
              ? "You need to verify your account before accessing this feature!"
              : "Your account is currently banned from the game.",
          success: false
        })
      );
      navigate("/settings", { replace: true });
    }
  }, [verified, location.pathname, navigate, isGameBanned]);

  useEffect(() => {
    if (
      username === undefined &&
      !authFreeRoutes.some((route) => location.pathname.startsWith(route)) &&
      location.pathname !== "/"
    ) {
      navigate("/auth/login?error=login_required", { replace: true });
    }
  }, [username, location.pathname, navigate]);

  // The latest navigate, so the handlers below keep their identity as the location changes.
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  const endSession = useCallback(() => {
    dispatch(logout());
    navigateRef.current("/auth/login?error=login_required", { replace: true });
  }, [dispatch]);

  const signedIn = Boolean(username);
  const socket = useSocket();

  // The server answers 426 to a build that predates its protocol: the player must reload.
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    const show = () => setOutdated(true);
    window.addEventListener(OUTDATED_EVENT, show);
    return () => window.removeEventListener(OUTDATED_EVENT, show);
  }, []);

  // Every 2 minutes, check that the session is still alive: a 401 means it ended (password change,
  // ban or expiry), and the player is signed out here as well.
  useEffect(() => {
    if (!signedIn) return;
    const interval = setInterval(
      async () => {
        try {
          const res = await fetch(
            `${import.meta.env.VITE_API_URL}/api/auth/ping`,
            { credentials: "include" }
          );
          if (res.status === 401) endSession();
          // read to the end: the browser keeps a request open until its uncached body has been read
          await res.text();
        } catch (err) {
          console.error("User details ping failed", err);
        }
      },
      2 * 60 * 1000
    );

    return () => clearInterval(interval);
  }, [signedIn, endSession]);

  // The socket refuses a session the server no longer accepts and then stops retrying. A session
  // check that failed on the server says nothing about the session, so it is tried again.
  useEffect(() => {
    if (!signedIn || !socket) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const handleConnectError = (err: Error) => {
      if (err.message === "Authentication error") endSession();
      if (err.message === OUTDATED_MESSAGE) setOutdated(true);
      if (err.message === "Session check failed") {
        clearTimeout(retry);
        retry = setTimeout(() => socket.connect(), SESSION_CHECK_RETRY);
      }
    };
    socket.on("connect_error", handleConnectError);
    return () => {
      clearTimeout(retry);
      socket.off("connect_error", handleConnectError);
    };
  }, [signedIn, socket, endSession]);

  useLobbySocketRedirect();

  const Components = [
    { component: HomePage, path: "/" },
    { component: GameRoutes, path: "/play/*" },
    { component: LeaderboardRoutes, path: "/leaderboard/*" },
    { component: SettingsRoutes, path: "/settings/*" },
    { component: AboutPage, path: "/about/*" },
    { component: Authentication, path: "/auth/*" },
    { component: ProfileRoutes, path: "/profile/*" },
    { component: QuestionRequestRoutes, path: "/question-request/*" },
    { component: ContactForm, path: "/contact/*" },
    { component: NoAccess, path: "/noaccess" },
    { component: NoAccess, path: "*" }
  ];

  if (!isAuthChecked) {
    return null;
  }

  return (
    <>
      {outdated && (
        <div role="alert" className="update-banner">
          <span>{OUTDATED_MESSAGE}.</span>
          <button type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      )}
      {error && (
        <ErrorPopup key={timestampKey} message={error} success={isSuccess} />
      )}
      <NavigationBar />
      <Suspense fallback={<></>}>
        <Routes>
          {Components.map((comp) => {
            const ComponentName = comp.component;
            return (
              <Route
                key={comp.path}
                path={comp.path}
                element={<ComponentName />}
              />
            );
          })}
        </Routes>
      </Suspense>
    </>
  );
}

export default App;
