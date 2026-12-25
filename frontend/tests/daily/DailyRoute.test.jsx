import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import AppRoutes from "../../src/components/AppRoutes";
import { open, picture, playing, stubServer } from "./dailyHarness";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the Daily Meme's address", () => {
  it("opens today's puzzle at /daily", async () => {
    stubServer({ "GET /api/daily/today": [playing] });
    store.dispatch(
      setUser({ username: "player", verified: true, role: "user" })
    );
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/daily"]}>
          <AppRoutes />
        </MemoryRouter>
      </Provider>
    );

    expect(
      await screen.findByRole("heading", { name: "Daily Meme #111" })
    ).toBeInTheDocument();
  });
});

describe("a picture that does not load", () => {
  it("says so in its place", async () => {
    stubServer({ "GET /api/daily/today": [playing] });
    open();

    fireEvent.error(await picture());

    expect(screen.getByText("Image unavailable")).toBeInTheDocument();
  });

  it("can be asked for again", async () => {
    stubServer({ "GET /api/daily/today": [playing] });
    open();
    fireEvent.error(await picture());

    fireEvent.click(
      screen.getByRole("button", { name: "Try the picture again" })
    );

    expect(await picture()).toBeInTheDocument();
    expect(screen.queryByText("Image unavailable")).not.toBeInTheDocument();
  });
});
