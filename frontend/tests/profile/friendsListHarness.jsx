import React from "react";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AllCommunityModule, ModuleRegistry } from "ag-grid-community";
import FriendsList from "../../src/components/profilepage/FriendsList.tsx";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearError } from "../../src/redux/errorSlice";

ModuleRegistry.registerModules([AllCommunityModule]);

export const reply = (status, body) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

export const renderList = (username, otherRoutes) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/profile/${username}/friends`]}>
        <Routes>
          <Route path="/profile/:username/friends" element={<FriendsList />} />
          {otherRoutes}
        </Routes>
      </MemoryRouter>
    </Provider>
  );

// Signed in as "me", with no message left over from an earlier test.
export const resetFriendsList = () => {
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
  };
  store.dispatch(clearError());
  store.dispatch(setUser({ username: "me", role: "user", gameBan: false }));
};
