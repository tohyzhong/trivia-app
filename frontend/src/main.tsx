import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import store from "./redux/store";
import App from "./App";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import React from "react";
import { BrowserRouter } from "react-router-dom";
import ErrorBoundary from "./components/ErrorBoundary";
import { SocketProvider } from "./context/SocketContext";
import { sendClientVersion } from "./utils/clientVersion";

ModuleRegistry.registerModules([AllCommunityModule]);
// Every API call names the build that makes it, so the server can turn an outdated one away.
sendClientVersion();
const root = document.getElementById("root") as HTMLElement;
if (root !== null) {
  createRoot(root).render(
    // <StrictMode>
    <ErrorBoundary>
      <Provider store={store}>
        <SocketProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </SocketProvider>
      </Provider>
    </ErrorBoundary>
    /* </StrictMode>, */
  );
}
