import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import "@testing-library/jest-dom";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { useLinkToken } from "../../src/hooks/useLinkToken";

// The button opens `go`, the way a link opened later in the same tab would.
const Probe = ({ go }) => {
  const token = useLinkToken();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="token">{token ?? "none"}</output>
      <output data-testid="location">{pathname + search + hash}</output>
      <button onClick={() => navigate(go)}>open</button>
      <button onClick={() => navigate(-1)}>back</button>
    </>
  );
};

const renderAt = (url, go) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Probe go={go} />
    </MemoryRouter>
  );

describe("useLinkToken", () => {
  it("reads the token from the fragment and drops the fragment from the address", () => {
    renderAt("/settings/verify-action?action=verify#token=abc");

    expect(screen.getByTestId("token")).toHaveTextContent("abc");
    expect(screen.getByTestId("location")).toHaveTextContent(
      /^\/settings\/verify-action\?action=verify$/
    );
  });

  it("has no token when the fragment carries none", () => {
    renderAt("/settings/verify-action?action=verify&token=old");

    expect(screen.getByTestId("token")).toHaveTextContent("none");
  });

  it("reads a link opened later in a tab already on the same path and query", () => {
    renderAt(
      "/settings/verify-action?action=verify",
      "/settings/verify-action?action=verify#token=fresh"
    );
    expect(screen.getByTestId("token")).toHaveTextContent("none");

    fireEvent.click(screen.getByText("open"));

    expect(screen.getByTestId("token")).toHaveTextContent("fresh");
    expect(screen.getByTestId("location")).toHaveTextContent(
      /^\/settings\/verify-action\?action=verify$/
    );
  });

  it("replaces an earlier token with the one of a newly opened link", () => {
    renderAt(
      "/auth/forgotpassword#token=first",
      "/auth/forgotpassword#token=second"
    );

    fireEvent.click(screen.getByText("open"));

    expect(screen.getByTestId("token")).toHaveTextContent("second");
  });

  it("replaces the token entry so going back skips the token address", () => {
    render(
      <MemoryRouter
        initialEntries={["/before", "/settings/verify-action#token=abc"]}
        initialIndex={1}
      >
        <Probe go="/x" />
      </MemoryRouter>
    );
    expect(screen.getByTestId("token")).toHaveTextContent("abc");

    fireEvent.click(screen.getByText("back"));

    expect(screen.getByTestId("location")).toHaveTextContent(/^\/before$/);
  });
});
