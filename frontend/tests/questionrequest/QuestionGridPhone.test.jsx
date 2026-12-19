import React from "react";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubPhone } from "../utils/phone";

const grid = vi.hoisted(() => ({ props: null }));
vi.mock("ag-grid-react", () => ({
  AgGridReact: (props) => {
    grid.props = props;
    return null;
  }
}));

import QuestionGrid from "../../src/components/questionrequest/admin/QuestionGrid";

const queue = {
  isLoading: false,
  loadError: null,
  waitingTotal: 1,
  categories: [],
  busyIds: new Set(),
  classicQuestions: [{ _id: "q1", question: "Q?", category: "Art" }],
  knowledgeQuestions: [{ _id: "q1", question: "Q?" }]
};
const inputs = {
  selectedCategories: {},
  setSelectedCategories: vi.fn(),
  editedDifficulties: {},
  setEditedDifficulties: vi.fn()
};

const columnsOf = (mode, shownQueue = queue) => {
  render(
    <QuestionGrid
      mode={mode}
      queue={shownQueue}
      inputs={inputs}
      onApprove={vi.fn()}
      onReject={vi.fn()}
      onOpen={vi.fn()}
    />
  );
  return grid.props.columnDefs;
};
const shown = (columns) =>
  columns.filter((column) => !column.hide).map((column) => column.headerName);

afterEach(() => vi.unstubAllGlobals());

describe("the moderation queue's columns", () => {
  it.each(["Classic", "Knowledge"])(
    "show only the question and its actions on a phone (%s)",
    (mode) => {
      stubPhone();
      expect(shown(columnsOf(mode))).toEqual(["Question", "Actions"]);
    }
  );

  it("fit a phone's width and keep their cells in the page", () => {
    stubPhone();
    const columns = columnsOf("Classic");
    const widths = columns.filter((c) => !c.hide).map((c) => c.minWidth);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeLessThanOrEqual(
      342
    );
    expect(grid.props.suppressColumnVirtualisation).toBe(true);
  });

  it.each(["Classic", "Knowledge"])(
    "stay the question and its actions when one is reported (%s)",
    (mode) => {
      stubPhone();
      const reported = [{ _id: "q1", question: "Q?", reportCount: 2 }];
      const columns = columnsOf(mode, {
        ...queue,
        classicQuestions: reported,
        knowledgeQuestions: reported
      });
      expect(shown(columns)).toEqual(["Question", "Actions"]);
      const widths = columns.map((c) => c.minWidth);
      expect(widths.reduce((sum, width) => sum + width, 0)).toBeLessThanOrEqual(
        342
      );
    }
  );

  it("stay as they were on a wide screen, with no width floors", () => {
    const columns = columnsOf("Classic");
    expect(shown(columns)).toEqual([
      "Question",
      "Category",
      "Difficulty",
      "Actions"
    ]);
    expect(columns.map((c) => c.minWidth)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined
    ]);
    expect(grid.props.suppressColumnVirtualisation).toBeFalsy();
  });
});
