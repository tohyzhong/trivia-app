import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link, NavLink, useLocation } from "react-router-dom";
import { FaCoins, FaPlus } from "react-icons/fa";
import { IoClose, IoMenu } from "react-icons/io5";
import { RootState } from "../../redux/store";
import { useIsPhone } from "../../hooks/useIsPhone";
import { HowToPlayEntry } from "../game/HowToPlay";
import LoginBar from "./LoginBar";
import LogoutButton from "./LogoutButton";
import PlayButton from "./PlayButton";
import ProfileSearch from "./ProfileSearch";
import type { useProfileSearch } from "./useProfileSearch";

/**
 * The balance, which only the game pages read from the server. A wider screen's page shows its own
 * bar with it.
 */
const MenuCoins = ({ onShop }: { onShop: () => void }) => {
  const currency = useSelector((state: RootState) => state.lobby.currency);
  const onGamePage = useLocation().pathname.startsWith("/play");
  const phone = useIsPhone();
  if (!phone || !onGamePage) return null;

  return (
    <button
      className="phone-menu-coins"
      aria-label={`${currency} coins, open the shop`}
      onClick={onShop}
    >
      <FaCoins className="coin-icon" />
      {currency}
      <span>Shop</span>
      <FaPlus />
    </button>
  );
};

/** Keeps Tab and Shift+Tab inside the open menu, which covers everything else. */
const wrapFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
  const stops = event.currentTarget.querySelectorAll<HTMLElement>(
    "a[href], button:not(:disabled), input"
  );
  const [from, to] = event.shiftKey
    ? [stops[0], stops[stops.length - 1]]
    : [stops[stops.length - 1], stops[0]];
  // The menu itself holds focus after a press on empty space.
  if (
    [from, event.currentTarget].includes(document.activeElement as HTMLElement)
  ) {
    event.preventDefault();
    to.focus();
  }
};

interface PhoneMenuProps {
  links: { name: string; path: string }[];
  search: ReturnType<typeof useProfileSearch>;
  authPending: boolean;
}

/** The account, the profile search, the Play button, the pages and sign-in or logout. */
const MenuBody = ({
  links,
  search,
  authPending,
  onShop
}: PhoneMenuProps & { onShop: () => void }) => {
  const { username, isAuthenticated } = useSelector(
    (state: RootState) => state.user
  );

  return (
    <div className="phone-menu-body">
      {isAuthenticated && (
        <>
          <div className="phone-menu-account">
            <p>
              Signed in as <Link to="/profile">{username}</Link>
            </p>
            <MenuCoins onShop={onShop} />
          </div>
          <ProfileSearch search={search} />
        </>
      )}
      <PlayButton />
      <ul className="phone-menu-links">
        {links.map(({ name, path }) => (
          <li key={path}>
            <NavLink to={path} end>
              {name}
            </NavLink>
          </li>
        ))}
        <li>
          <HowToPlayEntry />
        </li>
      </ul>
      <div className="phone-menu-foot">
        {isAuthenticated ? (
          <LogoutButton />
        ) : (
          <LoginBar authPending={authPending} />
        )}
      </div>
    </div>
  );
};

/** The navigation as a button that opens a full-screen menu. */
const PhoneMenu: React.FC<PhoneMenuProps & { onShop: () => void }> = ({
  links,
  search,
  authPending,
  onShop
}) => {
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) closer.current?.focus();
  }, [open]);

  // The bar outlives the sheet when the width crosses the breakpoint: focus goes to it, not to the
  // page. A layout effect runs while the sheet and its focus are still there.
  useLayoutEffect(() => {
    const menu = sheet.current;
    if (!menu) return;
    const bar = menu.closest("nav");
    return () => {
      if (menu.contains(document.activeElement)) bar?.focus();
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    opener.current?.focus();
  };

  return (
    <>
      <button
        ref={opener}
        className="icon-button"
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <IoMenu />
      </button>
      {open && (
        <div
          ref={sheet}
          className="phone-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          tabIndex={-1}
          // Picking a page or a profile closes the menu, also the one already shown.
          onClick={(event) =>
            (event.target as Element).closest("a, .profile-dropdown li") &&
            close()
          }
          onSubmit={() => search.searchQuery.trim() && close()}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
            if (event.key === "Tab") wrapFocus(event);
          }}
        >
          <div className="phone-menu-top">
            <h2>Menu</h2>
            <button
              ref={closer}
              className="icon-button"
              aria-label="Close menu"
              onClick={close}
            >
              <IoClose />
            </button>
          </div>
          <MenuBody
            links={links}
            search={search}
            authPending={authPending}
            onShop={() => {
              // The shop opens over the page, not over the menu.
              close();
              onShop();
            }}
          />
        </div>
      )}
    </>
  );
};

export default PhoneMenu;
