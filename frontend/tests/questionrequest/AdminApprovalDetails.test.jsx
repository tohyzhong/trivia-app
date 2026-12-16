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

describe("AdminApprovalDashboard details", () => {
  it("renders correct question details for classic and knowledge when clicked", async () => {
    global.fetch = vi
      .fn()
      // Initial classic fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockClassicQuestions,
            categories: ["General", "Meme God"]
          })
      })
      // Knowledge fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockKnowledgeQuestions,
            categories: ["General", "Meme God"]
          })
      });

    await renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("What is 2 + 2?"));

    await waitFor(() => {
      expect(screen.getByText("2 + 2 = 4")).toBeInTheDocument();
      expect(screen.getByText("Difficulty:")).toBeInTheDocument();
      expect(screen.getByText("Category:")).toBeInTheDocument();
      expect(screen.getByText("Correct Option:")).toBeInTheDocument();
      expect(screen.getByText("Explanation:")).toBeInTheDocument();
    });

    // Switch to knowledge
    const toggles = screen.getAllByText("Knowledge");
    toggles.forEach((toggle) => {
      fireEvent.click(toggle);
    });

    await waitFor(() => {
      expect(screen.getByText("image.jpg")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("image.jpg"));

    await waitFor(() => {
      expect(screen.getByText("Answer:")).toBeInTheDocument();
      expect(screen.getByText("Difficulty:")).toBeInTheDocument();
      expect(screen.getByText("Image:")).toBeInTheDocument();
      expect(screen.getByText("Contributor:")).toBeInTheDocument();
    });
  });
});

describe("AdminApprovalDashboard detail panel", () => {
  it("closes when the open question is clicked again", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        questions: mockClassicQuestions,
        categories: ["General"]
      })
    });
    await renderWithProviders();
    const row = await screen.findByText("What is 2 + 2?");
    fireEvent.click(row);
    await screen.findByText("Explanation:");

    fireEvent.click(row);

    await waitFor(() =>
      expect(screen.queryByText("Explanation:")).not.toBeInTheDocument()
    );
  });
});

describe("AdminApprovalDashboard search results", () => {
  it("filters questions by search query and shows correct details (classic & knowledge)", async () => {
    const extendedClassicQuestions = [
      {
        _id: "3",
        question: "What is 5 + 5?",
        options: ["9", "10", "11", "12"],
        correctOption: 2,
        explanation: "5 + 5 = 10",
        difficulty: 2,
        createdBy: "user3",
        type: "classic"
      }
    ];

    const extendedKnowledgeQuestions = [
      {
        _id: "4",
        question: "satellite.jpg",
        correctOption: "Mars",
        difficulty: 3,
        createdBy: "user4",
        type: "knowledge"
      }
    ];

    global.fetch = vi
      .fn()
      // Classic questions fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          questions: mockClassicQuestions,
          categories: ["General", "Meme God"]
        })
      })
      // Classic search questions fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => extendedClassicQuestions
      })
      // Knowledge questions fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            questions: mockKnowledgeQuestions,
            categories: ["General", "Meme God"]
          })
      })
      // Knowledge search questions fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => extendedKnowledgeQuestions
      });

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    });

    await act(() => {
      const searchInput = screen.getByPlaceholderText(
        "Search by Questions/Options or Search by User Contributor"
      );
      fireEvent.change(searchInput, { target: { value: "5" } });
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/api/questions/search-classic?searchQuery=5"),
        expect.objectContaining({ method: "GET", credentials: "include" })
      );
    });

    await waitFor(() => {
      expect(screen.getByText("What is 5 + 5?")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("What is 5 + 5?"));
    await waitFor(() => {
      expect(screen.getByText("5 + 5 = 10")).toBeInTheDocument();
      expect(screen.getByText("Difficulty:")).toBeInTheDocument();
      expect(screen.getByText("Category:")).toBeInTheDocument();
      expect(screen.getByText("Correct Option:")).toBeInTheDocument();
      expect(screen.getByText("Explanation:")).toBeInTheDocument();
    });

    // Switch to knowledge tab
    await act(() => {
      const knowledgeButtons = screen.getAllByText("Knowledge");
      knowledgeButtons.forEach((btn) => fireEvent.click(btn));
    });

    await waitFor(() => {
      expect(screen.getByText("image.jpg")).toBeInTheDocument();
    });

    await act(() => {
      const searchInput = screen.getByPlaceholderText(
        "Search by Questions/Options or Search by User Contributor"
      );
      fireEvent.change(searchInput, { target: { value: "s" } });
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining(
          "/api/questions/search-knowledge?searchQuery=s"
        ),
        expect.objectContaining({ method: "GET", credentials: "include" })
      );
    });

    await waitFor(() => {
      expect(screen.getByText("Mars")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Mars"));
    await waitFor(() => {
      expect(screen.getByText("Image:")).toBeInTheDocument();
      expect(screen.getByText("Difficulty:")).toBeInTheDocument();
      expect(screen.getByText("Answer:")).toBeInTheDocument();
      expect(screen.getByText("Contributor:")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Contributed by/)).not.toBeInTheDocument();
  });
});
