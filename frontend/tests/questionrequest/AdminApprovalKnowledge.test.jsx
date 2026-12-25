import "@testing-library/jest-dom";
import { act } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import {
  renderWithProviders,
  mockClassicQuestions,
  mockKnowledgeQuestions,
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

describe("AdminApprovalDashboard knowledge approval", () => {
  it("toggles to knowledge/classic/knowledge questions and approves", async () => {
    global.fetch = vi
      .fn()
      // Initial fetch for classic
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockClassicQuestions,
            categories: ["General", "Meme God"]
          })
      })
      // Fetch knowledge questions
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockKnowledgeQuestions,
            categories: ["General", "Meme God"]
          })
      })
      // Then back to classic
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockClassicQuestions,
            categories: ["General", "Meme God"]
          })
      })
      // finally knowledge questions
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockKnowledgeQuestions,
            categories: ["General", "Meme God"]
          })
      })
      // Approve knowledge
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await renderWithProviders();

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/api/questions/fetch-classic"),
        expect.objectContaining({ method: "GET", credentials: "include" })
      );
    });

    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    await act(() => {
      const toggles = screen.getAllByText("Knowledge");
      toggles.forEach((toggle) => {
        fireEvent.click(toggle);
      });
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/api/questions/fetch-knowledge"),
        expect.objectContaining({ method: "GET", credentials: "include" })
      );
    });

    await waitFor(() => {
      expect(screen.getByText("user2")).toBeInTheDocument();
      expect(screen.getByText("Earth")).toBeInTheDocument();
    });

    await act(() => {
      const toggles = screen.getAllByText("Classic");
      toggles.forEach((toggle) => {
        fireEvent.click(toggle);
      });
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/api/questions/fetch-classic"),
        expect.objectContaining({ method: "GET", credentials: "include" })
      );
    });

    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    await act(() => {
      const toggles = screen.getAllByText("Knowledge");
      toggles.forEach((toggle) => {
        fireEvent.click(toggle);
      });
    });

    await waitFor(() => {
      expect(screen.getByText("user2")).toBeInTheDocument();
      expect(screen.getByText("Earth")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Approve"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/api/questions/approve-knowledge/1"),
        expect.objectContaining({
          method: "PUT",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          body: JSON.stringify({
            category: null,
            difficulty: 2,
            __v: 0
          })
        })
      );
    });
  });
});

describe("AdminApprovalDashboard knowledge rejection", () => {
  it("rejects knowledge question", async () => {
    global.fetch = vi
      .fn()
      // Initial fetch for classic
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockClassicQuestions,
            categories: ["General", "Meme God"]
          })
      })
      // Fetch knowledge questions
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockKnowledgeQuestions,
            categories: ["General", "Meme God"]
          })
      })
      // Reject knowledge question
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    await act(() => {
      const toggles = screen.getAllByText("Knowledge");
      toggles.forEach((toggle) => {
        fireEvent.click(toggle);
      });
    });

    await waitFor(() => {
      expect(screen.getByText("user2")).toBeInTheDocument();
      expect(screen.getByText("Earth")).toBeInTheDocument();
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
        expect.stringContaining("/api/questions/reject-knowledge/1"),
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
