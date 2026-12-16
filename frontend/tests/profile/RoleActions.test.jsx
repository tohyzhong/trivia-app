import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import RoleActions from "../../src/components/profilepage/RoleActions.tsx";

const labelsFor = (viewer, target) => {
  render(
    <RoleActions
      viewerRole={viewer}
      targetRole={target}
      busy={false}
      onChange={vi.fn()}
    />
  );
  return screen.queryAllByRole("button").map((b) => b.textContent);
};

describe("RoleActions", () => {
  it.each([
    ["superadmin", "superadmin", ["Demote to Admin"]],
    ["superadmin", "admin", ["Demote to User", "Promote to Superadmin"]],
    ["superadmin", "user", ["Promote to Admin"]],
    ["admin", "user", ["Promote to Admin"]],
    ["admin", "admin", []],
    ["admin", "superadmin", []],
    ["user", "user", []]
  ])("%s managing a %s may: %j", (viewer, target, labels) => {
    expect(labelsFor(viewer, target)).toEqual(labels);
  });

  it("hands the new role to the caller when a button is pressed", () => {
    const onChange = vi.fn();
    render(
      <RoleActions
        viewerRole="superadmin"
        targetRole="admin"
        busy={false}
        onChange={onChange}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Demote to User" }));

    expect(onChange).toHaveBeenCalledWith("user");
  });

  it("disables every button while a change is sent", () => {
    render(
      <RoleActions
        viewerRole="superadmin"
        targetRole="admin"
        busy={true}
        onChange={vi.fn()}
      />
    );

    for (const button of screen.getAllByRole("button"))
      expect(button).toHaveAttribute("aria-disabled", "true");
  });
});
