import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import ProfileRoutes from "../../src/components/profilepage/ProfileRoutes.tsx";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";

const reply = (body) =>
  Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

beforeEach(() => {
  global.fetch = vi.fn(() => new Promise(() => {}));
  store.dispatch(setUser({ username: "me", role: "user" }));
});

const renderAt = (path, extra = null) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        {extra}
        <Routes>
          <Route path="/profile/*" element={<ProfileRoutes />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

describe("ProfileRoutes", () => {
  it("shows a not-found page for an address under a profile that does not exist", () => {
    renderAt("/profile/someone/zzz");

    expect(screen.getByText("Page not found")).toBeInTheDocument();
  });

  it("starts the manage page for another player empty, so a ban reason and code typed for the first are gone", async () => {
    store.dispatch(setUser({ username: "boss", role: "admin" }));
    global.fetch = vi.fn((url) => {
      const name = url.split("/").pop();
      return reply({
        username: name,
        role: "user",
        profilePicture: "",
        verified: true,
        chatBan: false,
        gameBan: false
      });
    });
    renderAt(
      "/profile/alice/manage",
      <Link to="/profile/bob/manage">Go to bob</Link>
    );
    fireEvent.change(await screen.findByLabelText("Chat ban reason"), {
      target: { value: "Spamming" }
    });
    fireEvent.change(screen.getByLabelText("Authenticator code"), {
      target: { value: "123456" }
    });

    fireEvent.click(screen.getByText("Go to bob"));

    expect(
      await screen.findByRole("heading", { name: /Manage bob's Profile/ })
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Chat ban reason")).toHaveValue("");
    expect(screen.getByLabelText("Authenticator code")).toHaveValue("");
  });
});
