import React from "react";
import { Routes, Route, useParams } from "react-router-dom";
import Profile from "./Profile";
import FriendsList from "./FriendsList";
import MatchHistory from "./MatchHistory";
import ManageUser from "./ManageUser";

// A new username remounts the page, so nothing of the previous player (a loading flag, a list) carries over.
const PerUser: React.FC<{ page: React.ComponentType }> = ({ page: Page }) => {
  const { username } = useParams<{ username: string }>();
  return <Page key={username} />;
};

const ProfileRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/:username" element={<PerUser page={Profile} />} />
      <Route
        path="/:username/friends"
        element={<PerUser page={FriendsList} />}
      />
      <Route
        path="/:username/matchhistory"
        element={<PerUser page={MatchHistory} />}
      />
      <Route path="/:username/manage" element={<PerUser page={ManageUser} />} />
      <Route path="/" element={<Profile />} />
      <Route
        path="*"
        element={<div className="not-found">Page not found</div>}
      />
    </Routes>
  );
};

export default ProfileRoutes;
