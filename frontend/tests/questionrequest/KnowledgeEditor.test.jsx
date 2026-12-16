import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import KnowledgeEditor from "../../src/components/questionrequest/admin/KnowledgeEditor";

const question = {
  _id: "7",
  question: "https://img.example/earth.jpg",
  correctOption: "Earth",
  difficulty: 2,
  createdBy: "user2",
  type: "knowledge"
};

const show = (props = {}) => {
  const onSave = vi.fn();
  const onCancel = vi.fn();
  render(
    <KnowledgeEditor
      question={question}
      busy={false}
      onSave={onSave}
      onCancel={onCancel}
      {...props}
    />
  );
  return { onSave, onCancel };
};
const address = () => screen.getAllByRole("textbox")[0];
const answer = () => screen.getAllByRole("textbox")[1];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // A picture loads unless its address says "broken".
  vi.stubGlobal(
    "Image",
    class {
      set src(a) {
        if (a.includes("broken")) this.onerror?.();
        else this.onload?.();
      }
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("KnowledgeEditor", () => {
  it("starts from the question's picture, difficulty and answer", () => {
    show();

    expect(address()).toHaveValue("https://img.example/earth.jpg");
    expect(screen.getByRole("spinbutton")).toHaveValue(2);
    expect(answer()).toHaveValue("Earth");
  });

  it("hands the edited question and whether its picture loads to Save", async () => {
    const { onSave } = show();
    fireEvent.change(address(), {
      target: { value: "https://img.example/mars.jpg" }
    });
    fireEvent.change(answer(), { target: { value: "Mars" } });
    fireEvent.change(screen.getByRole("spinbutton"), {
      target: { value: "4" }
    });
    await act(() => vi.advanceTimersByTimeAsync(1000));

    fireEvent.click(screen.getByText("Save"));

    expect(onSave).toHaveBeenCalledExactlyOnceWith(
      {
        ...question,
        question: "https://img.example/mars.jpg",
        correctOption: "Mars",
        difficulty: 4
      },
      true
    );
  });

  it("says the picture does not load when it does not", async () => {
    const { onSave } = show();
    fireEvent.change(address(), {
      target: { value: "https://img.example/broken.jpg" }
    });
    await act(() => vi.advanceTimersByTimeAsync(1000));

    fireEvent.click(screen.getByText("Save"));

    expect(onSave.mock.calls[0][1]).toBe(false);
  });

  it("says the picture is not known while the address is still being typed", () => {
    const { onSave } = show();
    fireEvent.change(address(), {
      target: { value: "https://img.example/mars.jpg" }
    });

    fireEvent.click(screen.getByText("Save"));

    expect(onSave.mock.calls[0][1]).toBeNull();
  });

  it("closes without saving on Cancel", () => {
    const { onSave, onCancel } = show();

    fireEvent.click(screen.getByText("Cancel"));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });
});
