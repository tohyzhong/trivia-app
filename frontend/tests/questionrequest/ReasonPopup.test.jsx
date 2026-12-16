import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ReasonPopup from "../../src/components/questionrequest/admin/ReasonPopup";

const show = (props = {}) => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <ReasonPopup
      title="Reason for Rejection"
      confirmLabel="Reject"
      confirmTestId="reject-button"
      busy={false}
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    />
  );
  return { onConfirm, onCancel };
};

describe("ReasonPopup", () => {
  it("names the action on its title and its confirm button", () => {
    show({
      title: "Reason for Deletion",
      confirmLabel: "Delete",
      confirmTestId: "delete-button"
    });

    expect(screen.getByText("Reason for Deletion")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toHaveAttribute(
      "data-testid",
      "delete-button"
    );
    expect(
      screen.queryByRole("button", { name: "Reject" })
    ).not.toBeInTheDocument();
  });

  it("hands the typed reason to the confirm action", () => {
    const { onConfirm } = show();
    fireEvent.change(screen.getByPlaceholderText(/Optional/), {
      target: { value: "wrong answer key" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));

    expect(onConfirm).toHaveBeenCalledExactlyOnceWith("wrong answer key");
  });

  it("confirms with no reason when none was typed", () => {
    const { onConfirm } = show();

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));

    expect(onConfirm).toHaveBeenCalledExactlyOnceWith("");
  });

  it("closes without confirming on Cancel", () => {
    const { onConfirm, onCancel } = show();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps the reason and does not confirm while the question is busy", () => {
    const { onConfirm } = show({ busy: true });
    fireEvent.change(screen.getByPlaceholderText(/Optional/), {
      target: { value: "wrong answer key" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText(/Optional/)).toHaveValue(
      "wrong answer key"
    );
  });
});
