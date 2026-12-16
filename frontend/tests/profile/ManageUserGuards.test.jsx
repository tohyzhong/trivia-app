import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ManageUser from "../../src/components/profilepage/ManageUser.tsx";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearError } from "../../src/redux/errorSlice";

const reply = (status, body) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

const managed = {
  username: "target",
  role: "user",
  profilePicture: "",
  verified: true,
  chatBan: false,
  gameBan: false
};

const renderManage = (path = "/profile/target/manage") =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/profile/:username/manage" element={<ManageUser />} />
          <Route path="/profile/:username" element={<div>Profile page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const asAdmin = () =>
  store.dispatch(setUser({ username: "boss", role: "admin" }));

beforeEach(() => {
  store.dispatch(clearError());
  global.fetch = vi.fn((url) =>
    url.includes("/api/profile/manage/")
      ? reply(200, managed)
      : reply(200, { message: "done" })
  );
});

describe("ManageUser access", () => {
  it("sends an ordinary player back without loading the managed profile", async () => {
    store.dispatch(setUser({ username: "player", role: "user" }));
    renderManage();

    expect(await screen.findByText("Profile page")).toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBe("Unauthorised attempt.");
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("ManageUser ban reason", () => {
  beforeEach(asAdmin);

  it("does not send a ban whose reason is blank", async () => {
    renderManage();
    fireEvent.change(await screen.findByLabelText("Authenticator code"), {
      target: { value: "123456" }
    });

    fireEvent.click(screen.getByRole("button", { name: /Chat Ban target/ }));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Enter a reason first.")
    );
    expect(
      global.fetch.mock.calls.filter(([url]) => url.endsWith("/chatban"))
    ).toHaveLength(0);
  });

  it("sends the reason without the spaces around it", async () => {
    renderManage();
    fireEvent.change(await screen.findByLabelText("Authenticator code"), {
      target: { value: "123456" }
    });
    fireEvent.change(
      screen.getByPlaceholderText(/Enter a reason for chat banning/),
      { target: { value: "  Spamming  " } }
    );

    fireEvent.click(screen.getByRole("button", { name: /Chat Ban target/ }));

    await waitFor(() =>
      expect(
        global.fetch.mock.calls.some(([url]) => url.endsWith("/chatban"))
      ).toBe(true)
    );
    const [, init] = global.fetch.mock.calls.find(([url]) =>
      url.endsWith("/chatban")
    );
    expect(JSON.parse(init.body).reason).toBe("Spamming");
  });

  it("sends one ban for a double click and disables the button meanwhile", async () => {
    let finish;
    global.fetch = vi.fn((url) => {
      if (url.includes("/api/profile/manage/")) return reply(200, managed);
      if (url.endsWith("/chatban"))
        return new Promise((resolve) => {
          finish = () => resolve(reply(200, { message: "done" }));
        });
      return reply(200, {});
    });
    renderManage();
    fireEvent.change(await screen.findByLabelText("Authenticator code"), {
      target: { value: "123456" }
    });
    fireEvent.change(
      screen.getByPlaceholderText(/Enter a reason for chat banning/),
      { target: { value: "Spamming" } }
    );
    const button = screen.getByRole("button", { name: /Chat Ban target/ });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(
      global.fetch.mock.calls.filter(([url]) => url.endsWith("/chatban"))
    ).toHaveLength(1);
    finish();
    await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
  });
});

describe("ManageUser form behaviour", () => {
  beforeEach(asAdmin);

  const enterCode = async (code = "123456") =>
    fireEvent.change(await screen.findByLabelText("Authenticator code"), {
      target: { value: code }
    });

  it("tells the chat and the game ban reason fields apart", async () => {
    renderManage();
    await enterCode();

    expect(screen.getByLabelText("Chat ban reason")).toBeInTheDocument();
    expect(screen.getByLabelText("Game ban reason")).toBeInTheDocument();
  });

  it("sends a ban when the reason field is submitted with Enter", async () => {
    renderManage();
    await enterCode();
    const reason = screen.getByLabelText("Game ban reason");
    fireEvent.change(reason, { target: { value: "Cheating" } });

    fireEvent.submit(reason.closest("form"));

    await waitFor(() =>
      expect(
        global.fetch.mock.calls.some(([url]) =>
          url.endsWith("/api/profile/ban")
        )
      ).toBe(true)
    );
  });

  it("sends the authenticator code without the spaces around it", async () => {
    renderManage();
    await enterCode(" 123456 ");
    fireEvent.change(screen.getByLabelText("Chat ban reason"), {
      target: { value: "Spamming" }
    });

    fireEvent.click(screen.getByRole("button", { name: /Chat Ban target/ }));

    await waitFor(() =>
      expect(
        global.fetch.mock.calls.some(([url]) => url.endsWith("/chatban"))
      ).toBe(true)
    );
    const [, init] = global.fetch.mock.calls.find(([url]) =>
      url.endsWith("/chatban")
    );
    expect(JSON.parse(init.body).mfaCode).toBe("123456");
  });

  it("does not start a second action while one is running, so the one-time code is spent once", async () => {
    store.dispatch(setUser({ username: "boss", role: "superadmin" }));
    let finish;
    global.fetch = vi.fn((url) => {
      if (url.includes("/api/profile/manage/")) return reply(200, managed);
      if (url.includes("/updaterole/"))
        return new Promise((resolve) => {
          finish = () => resolve(reply(200, { message: "done" }));
        });
      return reply(200, {});
    });
    renderManage();
    await enterCode();
    fireEvent.change(screen.getByLabelText("Game ban reason"), {
      target: { value: "Cheating" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Promote to Admin" }));
    fireEvent.click(screen.getByRole("button", { name: /Game Ban target/ }));

    expect(
      global.fetch.mock.calls.some(([url]) => url.endsWith("/api/profile/ban"))
    ).toBe(false);
    finish();
    await waitFor(() => expect(store.getState().error.success).toBe(true));
  });

  it("treats the viewer's own name as the same whatever its case", async () => {
    store.dispatch(setUser({ username: "Target", role: "admin" }));
    renderManage();

    expect(await screen.findByText("Profile page")).toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBe(
      "You cannot manage your own account's status"
    );
  });

  it("keeps the keyboard focus on the page heading after a role change", async () => {
    store.dispatch(setUser({ username: "boss", role: "superadmin" }));
    renderManage();
    await enterCode();

    fireEvent.click(screen.getByRole("button", { name: "Promote to Admin" }));

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: /Manage target's Profile/ })
      ).toHaveFocus()
    );
  });
});

describe("ManageUser actions that are refused", () => {
  beforeEach(() => {
    store.dispatch(setUser({ username: "boss", role: "superadmin" }));
  });

  const type = async (label, value) =>
    fireEvent.change(await screen.findByLabelText(label), {
      target: { value }
    });
  const chatBan = () => screen.getByRole("button", { name: /Chat Ban target/ });
  const sent = (end) =>
    global.fetch.mock.calls.filter(([url]) => url.endsWith(end));
  const toast = () => store.getState().error.errorMessage;
  const finished = () =>
    waitFor(() => expect(chatBan()).not.toHaveAttribute("aria-disabled"));

  it("treats a code of only spaces as no code, and keeps the typed reason", async () => {
    renderManage();
    await type("Authenticator code", "   ");
    await type("Chat ban reason", "Spamming");

    fireEvent.click(chatBan());
    await finished();

    expect(toast()).toBe("Enter your authenticator code first.");
    expect(sent("/chatban")).toHaveLength(0);
    expect(screen.getByLabelText("Chat ban reason")).toHaveValue("Spamming");
  });

  it("does not send a ban whose reason is only spaces", async () => {
    renderManage();
    await type("Authenticator code", "123456");
    await type("Chat ban reason", "   ");

    fireEvent.click(chatBan());
    await finished();

    expect(toast()).toBe("Enter a reason first.");
    expect(sent("/chatban")).toHaveLength(0);
    expect(screen.getByLabelText("Chat ban reason")).toHaveValue("   ");
  });

  it("keeps the reason when the server refuses the ban and nothing changed", async () => {
    global.fetch = vi.fn((url) =>
      url.includes("/api/profile/manage/")
        ? reply(200, managed)
        : reply(403, { message: "That code was already used." })
    );
    renderManage();
    await type("Authenticator code", "123456");
    await type("Chat ban reason", "Spamming");

    fireEvent.click(chatBan());
    await finished();

    expect(sent("/api/profile/manage/target")).toHaveLength(2);
    expect(screen.getByLabelText("Chat ban reason")).toHaveValue("Spamming");
  });

  it("sends a role change its code without the spaces around it", async () => {
    renderManage();
    await type("Authenticator code", " 123456 ");

    fireEvent.click(screen.getByRole("button", { name: "Promote to Admin" }));
    await finished();

    const [[, init]] = sent("/updaterole/target");
    expect(JSON.parse(init.body).mfaCode).toBe("123456");
  });
});
