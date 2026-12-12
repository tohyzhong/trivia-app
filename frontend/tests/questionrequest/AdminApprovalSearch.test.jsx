import "@testing-library/jest-dom";
import React from "react";
import { act } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";

ModuleRegistry.registerModules([AllCommunityModule]);

const classicQuestions = [
  {
    _id: "2",
    question: "What is 2 + 2?",
    options: ["1", "2", "3", "4"],
    correctOption: 4,
    explanation: "2 + 2 = 4",
    difficulty: 1,
    createdBy: "user1",
    type: "classic"
  }
];

describe("AdminApprovalDashboard search", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    store.dispatch(
      setUser({
        username: "testuser",
        email: "test@test.com",
        verified: true,
        chatBan: false,
        gameBan: false,
        role: "admin"
      })
    );
  });

  it("sends the search text URL-encoded", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          questions: classicQuestions,
          categories: ["General"]
        })
      })
      .mockResolvedValueOnce({ ok: true, json: async () => [] });

    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminApprovalDashboard />
        </MemoryRouter>
      </Provider>
    );
    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    await act(() => {
      fireEvent.change(
        screen.getByPlaceholderText(
          "Search by Questions/Options or Search by User Contributor"
        ),
        { target: { value: "a&b" } }
      );
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining(
          "/api/questions/search-classic?searchQuery=a%26b"
        ),
        expect.anything()
      );
    });
  });
});
