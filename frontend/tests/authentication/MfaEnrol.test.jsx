import React from "react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import MfaEnrol from "../../src/components/authentication/MfaEnrol.tsx";
import Authentication from "../../src/components/authentication/Authentication.tsx";

const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body)
});

const SECRET = "KRSXG5CTMVRXEZLUKN2XAZLSKNSWG4TF"; // gitleaks:allow (public test value)
const URI = `otpauth://totp/The%20Rizz%20Quiz:qaadmin1?secret=${SECRET}&issuer=The%20Rizz%20Quiz`;
const RECOVERY_CODES = Array.from(
  { length: 10 },
  (_, index) => `code${index}-abcd-efgh-jkmn`
);

const callsTo = (path) =>
  fetch.mock.calls.filter(([url]) => url.endsWith(path));

const renderAt = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/auth/mfa-enrol" element={<MfaEnrol />} />
        <Route path="/auth/login" element={<p>login page</p>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue() }
  });
});

describe("MfaEnrol", () => {
  it("exchanges the link in the address for an enrolment step and shows the secret and address as text", async () => {
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }));

    renderAt("/auth/mfa-enrol#token=link-token");

    expect(await screen.findByText(SECRET)).toBeInTheDocument();
    expect(screen.getByText(URI)).toBeInTheDocument();
    expect(JSON.parse(callsTo("/api/mfa/enrol/link")[0][1].body)).toEqual({
      token: "link-token"
    });
    expect(callsTo("/api/mfa/enrol")).toHaveLength(1);
  });

  it("says that opening the emailed link again replaces the secret", async () => {
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }));

    renderAt("/auth/mfa-enrol#token=link-token");

    expect(
      await screen.findByText(
        /Opening the emailed link again replaces this secret/
      )
    ).toBeInTheDocument();
  });

  it("copies the secret and the address with their buttons", async () => {
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }));
    renderAt("/auth/mfa-enrol#token=link-token");
    await screen.findByText(SECRET);

    fireEvent.click(screen.getByRole("button", { name: "Copy secret" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy address" }));

    await waitFor(() =>
      expect(navigator.clipboard.writeText.mock.calls).toEqual([
        [SECRET],
        [URI]
      ])
    );
  });

  it("shows the recovery codes once a first code is confirmed, with a copy button", async () => {
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }))
      .mockResolvedValueOnce(reply({ recoveryCodes: RECOVERY_CODES }));
    renderAt("/auth/mfa-enrol#token=link-token");
    await screen.findByText(SECRET);

    fireEvent.change(screen.getByPlaceholderText(/6-digit code/i), {
      target: { value: "287082" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    for (const code of RECOVERY_CODES)
      expect(await screen.findByText(code)).toBeInTheDocument();
    expect(JSON.parse(callsTo("/api/mfa/enrol/confirm")[0][1].body)).toEqual({
      code: "287082"
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Copy recovery codes" })
    );
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        RECOVERY_CODES.join("\n")
      )
    );
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it("goes to the sign-in page once the codes are saved", async () => {
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }))
      .mockResolvedValueOnce(reply({ recoveryCodes: RECOVERY_CODES }));
    renderAt("/auth/mfa-enrol#token=link-token");
    await screen.findByText(SECRET);
    fireEvent.change(screen.getByPlaceholderText(/6-digit code/i), {
      target: { value: "287082" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    fireEvent.click(
      await screen.findByRole("button", { name: /I have saved them/i })
    );

    expect(screen.getByText("login page")).toBeInTheDocument();
  });
});

describe("MfaEnrol when something goes wrong", () => {
  it("shows why a wrong code was refused and keeps the secret on screen", async () => {
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }))
      .mockResolvedValueOnce(
        reply({ message: "That code is not valid." }, 400)
      );
    renderAt("/auth/mfa-enrol#token=link-token");
    await screen.findByText(SECRET);

    fireEvent.change(screen.getByPlaceholderText(/6-digit code/i), {
      target: { value: "000000" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(
      await screen.findByText("That code is not valid.")
    ).toBeInTheDocument();
    expect(screen.getByText(SECRET)).toBeInTheDocument();
  });

  it("says so when the link is used up or out of date, and shows no secret", async () => {
    fetch.mockResolvedValueOnce(
      reply({ error: "This token has already been used." }, 400)
    );

    renderAt("/auth/mfa-enrol#token=old-link");

    expect(
      await screen.findByText("This token has already been used.")
    ).toBeInTheDocument();
    expect(callsTo("/api/mfa/enrol")).toHaveLength(0);
  });

  it("is the page the mailed link opens under /auth", () => {
    render(
      <MemoryRouter initialEntries={["/auth/mfa-enrol"]}>
        <Routes>
          <Route path="/auth/*" element={<Authentication />} />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: "Set up your authenticator app" })
    ).toBeInTheDocument();
  });

  it("takes a second mailed link opened in the same tab after the first failed", async () => {
    fetch
      .mockResolvedValueOnce(reply({ error: "Invalid or expired token" }, 400))
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }));
    render(
      <MemoryRouter initialEntries={["/auth/mfa-enrol#token=old-link"]}>
        <Link to="/auth/mfa-enrol#token=fresh-link">the fresh link</Link>
        <Routes>
          <Route path="/auth/mfa-enrol" element={<MfaEnrol />} />
        </Routes>
      </MemoryRouter>
    );
    await screen.findByText("Invalid or expired token");

    fireEvent.click(screen.getByText("the fresh link"));

    expect(await screen.findByText(SECRET)).toBeInTheDocument();
    expect(
      callsTo("/api/mfa/enrol/link").map(([, init]) => JSON.parse(init.body))
    ).toEqual([{ token: "old-link" }, { token: "fresh-link" }]);
    expect(screen.queryByText("Invalid or expired token")).toBeNull();
  });

  it("offers a retry when only the secret failed, without exchanging the link again", async () => {
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ message: "This step has expired." }, 403))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }));
    renderAt("/auth/mfa-enrol#token=link-token");
    await screen.findByText("This step has expired.");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(SECRET)).toBeInTheDocument();
    expect(callsTo("/api/mfa/enrol/link")).toHaveLength(1);
    expect(callsTo("/api/mfa/enrol")).toHaveLength(2);
  });

  it("sends the code once when Confirm is pressed twice", async () => {
    let settle;
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }))
      .mockReturnValueOnce(new Promise((resolve) => (settle = resolve)));
    renderAt("/auth/mfa-enrol#token=link-token");
    await screen.findByText(SECRET);
    fireEvent.change(screen.getByPlaceholderText(/6-digit code/i), {
      target: { value: "287082" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(callsTo("/api/mfa/enrol/confirm")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    settle(reply({ recoveryCodes: RECOVERY_CODES }));
    expect(await screen.findByText(RECOVERY_CODES[0])).toBeInTheDocument();
  });

  it("says so when the clipboard refuses, instead of failing silently", async () => {
    navigator.clipboard.writeText.mockRejectedValue(new Error("denied"));
    fetch
      .mockResolvedValueOnce(reply({ username: "qaadmin1" }))
      .mockResolvedValueOnce(reply({ secret: SECRET, uri: URI }));
    renderAt("/auth/mfa-enrol#token=link-token");
    await screen.findByText(SECRET);

    fireEvent.click(screen.getByRole("button", { name: "Copy secret" }));

    expect(
      await screen.findByText("Copy failed: select the text")
    ).toBeInTheDocument();
  });

  it("asks for the mailed link when opened without one, and calls nothing", () => {
    renderAt("/auth/mfa-enrol");

    expect(screen.getByText(/Open the link in the email/i)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
