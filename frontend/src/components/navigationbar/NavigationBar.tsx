import React, { useEffect, useState } from "react";
import LoginBar from "./LoginBar";
import PlayButton from "./PlayButton";
import "../../styles/navbar.css";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { api } from "../../utils/api";

interface ProfileHit {
  username: string;
}

const SEARCH_PAUSE_MS = 200;
// A username has at most 32 characters.
const MAX_SEARCH_LENGTH = 32;

export const NavigationBar = () => {
  const isLoggedIn = useSelector(
    (state: RootState) => state.user.isAuthenticated
  );
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState("");
  const [matchingProfiles, setMatchingProfiles] = useState<ProfileHit[]>([]);

  const [navBar, updateNavBar] = useState([
    { name: "Home", path: "/" },
    { name: "About", path: "/about" },
    { name: "Leaderboard", path: "/leaderboard" }
  ]);

  // TODO: Find a cleaner way to do this?
  useEffect(() => {
    if (isLoggedIn) {
      updateNavBar([
        { name: "Home", path: "/" },
        { name: "About", path: "/about" },
        { name: "Profile", path: "/profile" },
        { name: "Settings", path: "/settings" },
        { name: "Help", path: "/contact" }
      ]);
    } else {
      updateNavBar([
        { name: "Home", path: "/" },
        { name: "About", path: "/about" },
        { name: "Help", path: "/contact" }
      ]);
    }
  }, [isLoggedIn]);

  const location = useLocation();
  useEffect(() => {
    const navItems = document.querySelectorAll(".nav-item a");
    navItems.forEach((item) => {
      if (item.getAttribute("href") === location.pathname) {
        item.classList.add("active");
      } else {
        item.classList.remove("active");
      }
    });
  }, [location.pathname, navBar]);

  // Search Bar
  const handleSearch = (e) => {
    e.preventDefault();
    // Enter opens the name that was typed, not an entry of a list that may be out of date.
    const typedName = searchQuery.trim();
    setSearchQuery("");
    setMatchingProfiles([]);

    if (typedName) {
      navigate(`/profile/${encodeURIComponent(typedName)}`);
      window.location.reload();
    }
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

  const handleInputChange = (e) => {
    setSearchQuery(e.target.value);
    if (!e.target.value.trim()) setMatchingProfiles([]);
  };

  const onAuthPage =
    location.pathname.startsWith("/auth") || location.pathname === "/noaccess";

  return !onAuthPage ? (
    <nav className="navbar">
      <PlayButton />

      <div className="nav-search">
        <ul className="nav-list">
          {navBar.map((item) => (
            <li key={item.name.toLowerCase() + "-button"} className="nav-item">
              <Link to={item.path}>{item.name}</Link>
            </li>
          ))}
        </ul>
        {isLoggedIn ? (
          <div className="search-bar">
            <form onSubmit={handleSearch} className="search-form">
              <input
                type="text"
                value={searchQuery}
                onChange={handleInputChange}
                maxLength={MAX_SEARCH_LENGTH}
                placeholder="Search for a profile"
              />
              <button type="submit">Search</button>
            </form>

            {matchingProfiles.length > 0 && (
              <div className="profile-dropdown">
                <ul>
                  {matchingProfiles.map((profile) => (
                    <li
                      key={profile.username}
                      onClick={() => {
                        navigate(`/profile/${profile.username}`);
                        setSearchQuery("");
                        setMatchingProfiles([]);
                      }}
                    >
                      {profile.username}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : null}
      </div>

      <LoginBar />
    </nav>
  ) : (
    <></>
  );
};

export default NavigationBar;
