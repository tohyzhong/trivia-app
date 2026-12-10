import React from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";

interface CategorySettingsProps {
  gameMode: string;
  selected: string[] | undefined;
  isCommunitySelected: boolean;
  disabled: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

/** What the questions are drawn from: classic categories, or knowledge's community switch. */
const CategorySettings: React.FC<CategorySettingsProps> = ({
  gameMode,
  selected,
  isCommunitySelected,
  disabled,
  onChange
}) => {
  const availableCategories = useSelector(
    (state: RootState) => state.lobby.categories
  );

  return (
    <>
      {gameMode === "classic" ? (
        <div className="game-lobby-settings-item">
          <label>Categories:</label>
          <div>
            {availableCategories.map((category) => (
              <div key={category} className="game-lobby-settings-category">
                <input
                  type="checkbox"
                  id={category}
                  name="categories"
                  value={category}
                  checked={
                    isCommunitySelected
                      ? category === "Community"
                      : selected?.includes(category)
                  }
                  onChange={onChange}
                  disabled={
                    (isCommunitySelected && category !== "Community") ||
                    disabled
                  }
                />
                <label htmlFor={category}>{category}</label>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="game-lobby-settings-item">
          <label>Community Mode:</label>
          <label>
            {isCommunitySelected ? "Enabled" : "Disabled"}
            <input
              type="checkbox"
              name="community"
              checked={isCommunitySelected}
              onChange={onChange}
              disabled={disabled}
            />
          </label>
        </div>
      )}
      {isCommunitySelected && (
        <div className="community-mode-warning-container">
          <p className="community-mode-warning">
            Note: Community Mode uses a separate question bank built from player
            contributions.{" "}
            {gameMode === "classic" &&
              "Other categories cannot be selected together with this mode."}
          </p>
        </div>
      )}
    </>
  );
};

export default CategorySettings;
