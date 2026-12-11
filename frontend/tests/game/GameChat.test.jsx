import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";

const renderChat = (chatMessages) =>
  render(
    <Provider store={store}>
      <GameChat lobbyId="abc123" chatMessages={chatMessages} />
    </Provider>
  );

describe("GameChat message rendering", () => {
  it("renders a string message", () => {
    renderChat([{ sender: "alice", message: "hello" }]);

    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("renders a numeric message as text without throwing", () => {
    renderChat([{ sender: "alice", message: 123 }]);

    expect(screen.getByText("123")).toBeInTheDocument();
  });

  it("renders a missing sender as blank, not 'undefined'", () => {
    renderChat([{ message: "hi" }]);

    expect(screen.getByText("hi")).toBeInTheDocument();
    expect(screen.queryByText("undefined")).not.toBeInTheDocument();
  });

  it("renders an object message and sender without throwing", () => {
    renderChat([{ sender: { a: 1 }, message: { a: 1 } }, { sender: "bob" }]);

    expect(screen.getAllByText("[object Object]").length).toBeGreaterThan(0);
  });
});
