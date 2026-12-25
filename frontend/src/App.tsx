import React from "react";
import "./styles/App.css";

import useAuth from "./hooks/useAuth";

import AppRoutes from "./components/AppRoutes";
import NavigationBar from "./components/navigationbar/NavigationBar";
import ErrorPopup from "./components/authentication/subcomponents/ErrorPopup";

import { useSelector } from "react-redux";
import { RootState } from "./redux/store";
import { useAccountRedirects } from "./hooks/useAccountRedirects";
import { useSocketRefusals } from "./hooks/useSocketRefusals";
import { useLobbySocketRedirect } from "./hooks/useLobbySocketRedirect";
import { OUTDATED_MESSAGE } from "./utils/clientVersion";
import Spinner from "./components/Spinner";

function App() {
  const isAuthChecked = useAuth();

  // Error popup
  const error = useSelector((state: RootState) => state.error.errorMessage);
  const isSuccess = useSelector((state: RootState) => state.error.success);
  const timestampKey = useSelector((state: RootState) => state.error.timestamp);
  const inDialog = useSelector((state: RootState) => state.error.inDialog);

  useAccountRedirects();
  const outdated = useSocketRefusals();
  useLobbySocketRedirect();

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
      {/* One popup at a time, so one timer: a second would dismiss a message held open. */}
      {error && !inDialog && (
        <ErrorPopup key={timestampKey} message={error} success={isSuccess} />
      )}
      <NavigationBar authPending={!isAuthChecked} />
      {isAuthChecked ? (
        <AppRoutes />
      ) : (
        // The session check can take a while on a cold server: show the app is alive, not a blank page.
        <div
          role="status"
          aria-label="Loading"
          style={{ display: "flex", justifyContent: "center", padding: 64 }}
        >
          <Spinner />
        </div>
      )}
    </>
  );
}

export default App;
