import "@testing-library/jest-dom";
import { act } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { setError } from "../../src/redux/errorSlice";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import {
  renderWithProviders,
  mockClassicQuestions,
  openQueue,
  queueOf,
  signInAdmin
} from "./adminDashboardHarness";

ModuleRegistry.registerModules([AllCommunityModule]);

vi.mock("../../src/redux/errorSlice", async () => {
  const actual = await vi.importActual("../../src/redux/errorSlice");
  return {
    ...actual,
    setError: vi.fn((payload) => ({ type: "error/setError", payload }))
  };
});

beforeEach(signInAdmin);

describe("AdminApprovalDashboard classic questions", () => {
  it("displays classic questions by default and allows approval", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          questions: mockClassicQuestions,
          categories: ["General", "Meme God"]
        })
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    await renderWithProviders();
    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });
    await act(() => {
      const dropdowns = document.querySelectorAll("select.category-select");
      dropdowns.forEach((dropdown) => {
        fireEvent.change(dropdown, { target: { value: "General" } });
      });
    });
    fireEvent.click(screen.getByText("Approve"));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/api/questions/approve-classic/2"),
        expect.objectContaining({
          method: "PUT",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          body: JSON.stringify({
            category: "General",
            difficulty: 1,
            __v: 0
          })
        })
      );
    });
  });
  it("displays classic questions by default and allows approval (custom category)", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockClassicQuestions,
            categories: ["General", "Meme God"]
          })
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    await act(() => {
      const dropdowns = document.querySelectorAll("select.category-select");
      dropdowns.forEach((dropdown) => {
        fireEvent.change(dropdown, { target: { value: "Other" } });
      });
    });

    fireEvent.click(screen.getByText("Approve"));

    await waitFor(() => {
      expect(screen.getByText("Enter Manual Category")).toBeInTheDocument();
    });

    const input = await screen.findByPlaceholderText(/Type category name/i);
    fireEvent.change(input, { target: { value: "Test Category" } });

    fireEvent.click(screen.getByTestId("approve-button"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/api/questions/approve-classic/2"),
        expect.objectContaining({
          method: "PUT",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          body: JSON.stringify({
            category: "Test Category",
            difficulty: 1,
            __v: 0
          })
        })
      );
    });
  });
});

describe("AdminApprovalDashboard classic questions: rejection", () => {
  it("reject classic question approval without category", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockClassicQuestions,
            categories: ["General", "Meme God"]
          })
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Approve"));

    await waitFor(() => {
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "Please select a category.",
        success: false
      });
    });
  });
  it("allows rejecting a classic question", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockClassicQuestions,
            categories: ["General", "Meme God"]
          })
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Reject"));

    await waitFor(() => {
      expect(screen.getByText("Reason for Rejection")).toBeInTheDocument();
    });

    const input = await screen.findByPlaceholderText(
      /Optional: Add a brief explanation/i
    );
    fireEvent.change(input, { target: { value: "test reason" } });

    fireEvent.click(screen.getByTestId("reject-button"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/api/questions/reject-classic/2"),
        expect.objectContaining({
          method: "DELETE",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          body: JSON.stringify({ reason: "test reason" })
        })
      );
    });
  });
});

describe("switching the question type while a popup is open", () => {
  it.each([
    [
      "manual category",
      "Enter Manual Category",
      () => {
        fireEvent.change(document.querySelector("select.category-select"), {
          target: { value: "Other" }
        });
        fireEvent.click(screen.getByText("Approve"));
      }
    ],
    [
      "rejection reason",
      "Reason for Rejection",
      () => fireEvent.click(screen.getByText("Reject"))
    ]
  ])("closes the %s popup and sends nothing", async (_, title, open) => {
    await openQueue(mockClassicQuestions, queueOf([], []));
    open();
    expect(screen.getByText(title)).toBeInTheDocument();

    fireEvent.click(screen.getAllByText("Knowledge")[1]);
    await act(async () => {});

    expect(screen.queryByText(title)).not.toBeInTheDocument();
    expect(
      global.fetch.mock.calls.filter(([, init]) => init.method !== "GET")
    ).toHaveLength(0);
  });
});
