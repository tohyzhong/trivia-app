import React, { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";

const HomePage = lazy(() => import("./homepage/HomePage"));
const GameRoutes = lazy(() => import("./game/GameRoutes"));
const LeaderboardRoutes = lazy(() => import("./leaderboard/LeaderboardRoutes"));
const SettingsRoutes = lazy(() => import("./settingspage/SettingsRoutes"));
const AboutPage = lazy(() => import("./about/AboutPage"));
const Authentication = lazy(() => import("./authentication/Authentication"));
const ProfileRoutes = lazy(() => import("./profilepage/ProfileRoutes"));
const QuestionRequestRoutes = lazy(
  () => import("./questionrequest/QuestionRequestRoutes")
);
const ContactForm = lazy(() => import("./contact/ContactForm"));
const NoAccess = lazy(() => import("./noaccess/NoAccess"));

const PAGES = [
  { component: HomePage, path: "/" },
  { component: GameRoutes, path: "/play/*" },
  { component: LeaderboardRoutes, path: "/leaderboard/*" },
  { component: SettingsRoutes, path: "/settings/*" },
  { component: AboutPage, path: "/about/*" },
  { component: Authentication, path: "/auth/*" },
  { component: ProfileRoutes, path: "/profile/*" },
  { component: QuestionRequestRoutes, path: "/question-request/*" },
  { component: ContactForm, path: "/contact/*" },
  { component: NoAccess, path: "/noaccess" },
  { component: NoAccess, path: "*" }
];

/** Every page of the app by its address, each loaded when first visited. */
const AppRoutes = () => (
  <Suspense fallback={<></>}>
    <Routes>
      {PAGES.map(({ component: Page, path }) => (
        <Route key={path} path={path} element={<Page />} />
      ))}
    </Routes>
  </Suspense>
);

export default AppRoutes;
