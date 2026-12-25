import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../src/App";
import Shop from "../../src/components/game/subcomponents/Shop";
import store from "../../src/redux/store";
import { setError } from "../../src/redux/errorSlice";
import { resetShop } from "./shopHarness";

// The app's own frame, with what it loads left out: its message is the one under test.
vi.mock("../../src/hooks/useAuth", () => ({ default: () => true }));
vi.mock("../../src/hooks/useAccountRedirects", () => ({
  useAccountRedirects: () => {}
}));
vi.mock("../../src/hooks/useSocketRefusals", () => ({
  useSocketRefusals: () => false
}));
vi.mock("../../src/hooks/useLobbySocketRedirect", () => ({
  useLobbySocketRedirect: () => {}
}));
vi.mock("../../src/components/AppRoutes", () => ({ default: () => null }));
vi.mock("../../src/components/navigationbar/NavigationBar", () => ({
  default: () => null
}));

beforeEach(() => {
  resetShop();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const App_ = ({ shop }) => (
  <Provider store={store}>
    <MemoryRouter>
      <App />
      {shop && <Shop onClose={() => {}} />}
    </MemoryRouter>
  </Provider>
);

const say = () =>
  act(() => {
    store.dispatch(
      setError({ errorMessage: "Not enough coins.", success: false })
    );
  });

describe("a message while the Shop is open", () => {
  it("is shown once, and stays for as long as it is being read", () => {
    render(<App_ shop />);
    say();

    fireEvent.mouseEnter(screen.getByRole("alert"));
    act(() => vi.advanceTimersByTime(8000));

    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("is the app's again once the Shop has closed", () => {
    const view = render(<App_ shop />);
    view.rerender(<App_ />);

    say();

    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
});
