import "@testing-library/jest-dom";
import React from "react";
import { vi } from "vitest";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";

export const renderWithProviders = (page = <AdminApprovalDashboard />) => {
  render(
    <Provider store={store}>
      <MemoryRouter>{page}</MemoryRouter>
    </Provider>
  );
};

export const mockClassicQuestions = [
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

export const mockKnowledgeQuestions = [
  {
    _id: "1",
    question: "image.jpg",
    correctOption: "Earth",
    difficulty: 2,
    createdBy: "user2",
    type: "knowledge"
  }
];

export const signInAdmin = () => {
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
};
