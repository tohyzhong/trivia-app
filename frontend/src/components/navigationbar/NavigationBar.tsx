import React from "react";
import LoginBar from "./LoginBar";
import PlayButton from "./PlayButton";
import "../../styles/navbar.css";
import { NavLink, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import ProfileSearch from "./ProfileSearch";
import { useProfileSearch } from "./useProfileSearch";
import PhoneMenu from "./PhoneMenu";
import GuestBanner from "./GuestBanner";
import { HowToPlayEntry } from "../game/HowToPlay";
import { useIsNavCollapsed } from "../../hooks/useIsPhone";

const SIGNED_OUT_LINKS = [
  { name: "Home", path: "/" },
  { name: "About", path: "/about" },
  { name: "Help", path: "/contact" }
];
const SIGNED_IN_LINKS = [
  { name: "Home", path: "/" },
  { name: "About", path: "/about" },
  { name: "Profile", path: "/profile" },
  { name: "Settings", path: "/settings" },
  { name: "Help", path: "/contact" }
];

interface NavigationBarProps {
  /** The session check has not finished: the player is not known to be signed in or out yet. */
  authPending?: boolean;
}

export const NavigationBar = ({ authPending = false }: NavigationBarProps) => {
  const isLoggedIn = useSelector(
    (state: RootState) => state.user.isAuthenticated
  );
  const search = useProfileSearch();
  const collapsed = useIsNavCollapsed();

  const links = isLoggedIn ? SIGNED_IN_LINKS : SIGNED_OUT_LINKS;
  const location = useLocation();

  const onAuthPage =
    location.pathname.startsWith("/auth") || location.pathname === "/noaccess";

  if (onAuthPage) return <></>;

  if (collapsed) {
    return (
      // Focusable by script only: a screen that replaces another starts the tab order here.
      <nav className="navbar collapsed" tabIndex={-1}>
        <GuestBanner />
        {/* A new page starts with the menu closed. */}
        <PhoneMenu
          key={location.pathname}
          links={links}
          search={search}
          authPending={authPending}
        />
      </nav>
    );
  }

  return (
    <nav className="navbar">
      <PlayButton />

      <div className="nav-search">
        <ul className="nav-list">
          {links.map((item) => (
            <li key={item.name.toLowerCase() + "-button"} className="nav-item">
              <NavLink to={item.path} end>
                {item.name}
              </NavLink>
            </li>
          ))}
          <li className="nav-item">
            <HowToPlayEntry />
          </li>
        </ul>
        {isLoggedIn ? <ProfileSearch search={search} /> : null}
      </div>

      <GuestBanner />

      <LoginBar authPending={authPending} />
    </nav>
  );
};

export default NavigationBar;
