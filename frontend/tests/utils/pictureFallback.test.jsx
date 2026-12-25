import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import defaultAvatar from "../../src/assets/default-avatar.jpg";
import ChatLine from "../../src/components/game/gamelobby/ChatLine";
import PlayerAvatar from "../../src/components/game/gamelobby/PlayerAvatar";
import ProfilePictureChange from "../../src/components/settingspage/ProfilePictureChange";
import QuestionDetails from "../../src/components/questionrequest/admin/QuestionDetails";

const GONE = `/api/pictures/${"f".repeat(64)}.webp`;

const shows = {
  "a chat line": (
    <ChatLine msg={{ sender: "ann" }} picture={GONE} text="hello" />
  ),
  "a score summary": <PlayerAvatar username="ann" picture={GONE} />,
  "the picture setting": (
    <Provider store={store}>
      <ProfilePictureChange
        username="ann"
        picture={GONE}
        onChanged={() => {}}
      />
    </Provider>
  )
};

describe("a picture that does not load", () => {
  it.each(Object.entries(shows))(
    "gives way to the default avatar in %s",
    (_, element) => {
      const { container } = render(element);
      const image = container.querySelector("img");

      fireEvent.error(image);

      expect(image).toHaveAttribute("src", defaultAvatar);
    }
  );

  it("is not asked for again when the default avatar fails too", () => {
    const { container } = render(shows["a score summary"]);
    const image = container.querySelector("img");
    fireEvent.error(image);
    const sources = [];
    Object.defineProperty(image, "src", { set: (to) => sources.push(to) });

    fireEvent.error(image);

    expect(sources).toEqual([]);
  });

  it("says so in place of a question's picture under review", () => {
    render(
      <QuestionDetails
        panel={{
          selectedQuestion: {
            _id: "q1",
            type: "knowledge",
            question: GONE,
            correctOption: "Doge",
            difficulty: 1
          },
          editModeQuestionId: null,
          setEditModeQuestionId: () => {}
        }}
        queue={{ busyIds: new Set(), categories: [] }}
        removals={{}}
        onSave={() => {}}
      />
    );

    fireEvent.error(screen.getByRole("img", { name: "Question image" }));

    expect(screen.getByText("Image unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
