import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import MfaStep from "../../src/components/authentication/subcomponents/MfaStep.tsx";

const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body)
});

const account = {
  email: "staff@example.test",
  verified: true,
  role: "admin",
  chatBan: false,
  gameBan: false
};

const renderStep = () => {
  const onSignedIn = vi.fn();
  const onCancel = vi.fn();
  render(<MfaStep onSignedIn={onSignedIn} onCancel={onCancel} />);
  return { onSignedIn, onCancel };
};

const enter = (code) => {
  fireEvent.change(
    screen.getByPlaceholderText(/Authenticator or recovery code/i),
    {
      target: { value: code }
    }
  );
  fireEvent.click(screen.getByRole("button", { name: /Verify/i }));
};

describe("MfaStep", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("sends the code to the verify route and hands the signed-in account on", async () => {
    fetch.mockResolvedValue(reply(account));
    const { onSignedIn } = renderStep();

    enter("287082");

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith(account));
    const [url, init] = fetch.mock.calls[0];
    expect(url).toContain("/api/mfa/verify");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body)).toEqual({ code: "287082" });
  });

  it("gives Back and Verify the looks of the sign-in page's pair", () => {
    renderStep();

    expect(screen.getByRole("button", { name: "Verify" })).toHaveClass(
      "action-button",
      "success"
    );
    expect(screen.getByRole("button", { name: "Back" })).toHaveClass(
      "back-button"
    );
  });

  it("takes a recovery code in the same field", async () => {
    fetch.mockResolvedValue(reply(account));
    const { onSignedIn } = renderStep();

    enter("abcd-efgh-jkmn-pqrs");

    await waitFor(() => expect(onSignedIn).toHaveBeenCalled());
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      code: "abcd-efgh-jkmn-pqrs"
    });
  });

  it("shows the server's message and signs nobody in when the code is refused", async () => {
    fetch.mockResolvedValue(reply({ message: "That code is not valid." }, 400));
    const { onSignedIn } = renderStep();

    enter("000000");

    expect(
      await screen.findByText("That code is not valid.")
    ).toBeInTheDocument();
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it("shows the replay hint the server gives for a code that was already used", async () => {
    fetch.mockResolvedValue(
      reply(
        { message: "That code was already used. Wait for the next one." },
        400
      )
    );
    renderStep();

    enter("287082");

    expect(
      await screen.findByText(
        "That code was already used. Wait for the next one."
      )
    ).toBeInTheDocument();
  });

  it("goes back to the password form, with the reason, when the step has expired", async () => {
    fetch.mockResolvedValue(
      reply({ message: "This step has expired. Sign in again." }, 403)
    );
    const { onCancel, onSignedIn } = renderStep();

    enter("287082");

    await waitFor(() =>
      expect(onCancel).toHaveBeenCalledWith(
        "This step has expired. Sign in again."
      )
    );
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it("goes back to the password form", () => {
    const { onCancel } = renderStep();

    fireEvent.click(screen.getByRole("button", { name: /Back/i }));

    expect(onCancel).toHaveBeenCalledWith();
  });
});
