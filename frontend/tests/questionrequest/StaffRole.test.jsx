import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import store from "../../src/redux/store";
import { logout, setUser } from "../../src/redux/userSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";
import QuestionTypeSelection from "../../src/components/questionrequest/QuestionTypeSelection";
import { queueOf, renderWithProviders } from "./adminDashboardHarness";

const signInAs = (role) =>
  store.dispatch(
    setUser({
      username: "someone",
      email: "someone@test.com",
      verified: true,
      chatBan: false,
      gameBan: false,
      role
    })
  );

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue(queueOf([], []));
});

// A role is one of the server's exact values, never text that merely contains "admin".
const notStaff = [
  ["no role (the session ended)", undefined],
  ["a player", "user"],
  ["a role that contains the word", "badmin"],
  ["a role that differs by case", "Admin"]
];

describe("the question type page", () => {
  it.each(notStaff)("hides the admin link for %s", (_, role) => {
    if (role === undefined) store.dispatch(logout());
    else signInAs(role);

    renderWithProviders(<QuestionTypeSelection />);

    expect(screen.getByText("Classic")).toBeInTheDocument();
    expect(screen.queryByText("Go to Admin Dashboard")).not.toBeInTheDocument();
  });

  it.each(["admin", "superadmin"])("shows the admin link for %s", (role) => {
    signInAs(role);

    renderWithProviders(<QuestionTypeSelection />);

    expect(screen.getByText("Go to Admin Dashboard")).toBeInTheDocument();
  });
});

describe("the admin dashboard", () => {
  it.each(notStaff)("refuses %s", (_, role) => {
    if (role === undefined) store.dispatch(logout());
    else signInAs(role);

    renderWithProviders(<AdminApprovalDashboard />);

    expect(screen.getByText("Access Denied")).toBeInTheDocument();
  });

  it.each(["admin", "superadmin"])("opens for %s", async (role) => {
    signInAs(role);

    renderWithProviders(<AdminApprovalDashboard />);

    expect(screen.queryByText("Access Denied")).not.toBeInTheDocument();
    expect(
      await screen.findByPlaceholderText(/Search by Questions/)
    ).toBeInTheDocument();
  });
});
