import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../utils/api";

interface ProfileHit {
  username: string;
}

const SEARCH_PAUSE_MS = 200;

const profilePath = (username: string) =>
  `/profile/${encodeURIComponent(username)}`;

/** The profile search's text, suggestions and the ways to open a profile. */
export const useProfileSearch = () => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [matchingProfiles, setMatchingProfiles] = useState<ProfileHit[]>([]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    // Enter opens the name that was typed, not an entry of a list that may be out of date.
    const typedName = searchQuery.trim();
    setSearchQuery("");
    setMatchingProfiles([]);

    if (typedName) navigate(profilePath(typedName));
  };

  // Suggestions follow the text after a pause; a newer search cancels the one still running.
  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const found = await api<ProfileHit[]>(
          `/api/profile/search-profiles?${new URLSearchParams({ query })}`,
          { signal: controller.signal }
        );
        if (!controller.signal.aborted) setMatchingProfiles(found);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error(err);
        setMatchingProfiles([]);
      }
    }, SEARCH_PAUSE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
    if (!e.target.value.trim()) setMatchingProfiles([]);
  };

  const openProfile = (username: string) => {
    navigate(profilePath(username));
    setSearchQuery("");
    setMatchingProfiles([]);
  };

  return {
    searchQuery,
    matchingProfiles,
    handleSearch,
    handleInputChange,
    openProfile
  };
};
