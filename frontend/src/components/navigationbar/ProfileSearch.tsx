import React from "react";
import type { useProfileSearch } from "./useProfileSearch";

// A username has at most 32 characters.
const MAX_SEARCH_LENGTH = 32;

const ProfileSearch: React.FC<{
  search: ReturnType<typeof useProfileSearch>;
}> = ({ search }) => (
  <div className="search-bar">
    <form onSubmit={search.handleSearch} className="search-form">
      <input
        type="text"
        value={search.searchQuery}
        onChange={search.handleInputChange}
        maxLength={MAX_SEARCH_LENGTH}
        placeholder="Search for a profile"
      />
      <button type="submit">Search</button>
    </form>

    {search.matchingProfiles.length > 0 && (
      <div className="profile-dropdown">
        <ul>
          {search.matchingProfiles.map((profile) => (
            <li
              key={profile.username}
              onClick={() => search.openProfile(profile.username)}
            >
              {profile.username}
            </li>
          ))}
        </ul>
      </div>
    )}
  </div>
);

export default ProfileSearch;
