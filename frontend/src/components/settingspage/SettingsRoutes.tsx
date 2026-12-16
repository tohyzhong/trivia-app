import React from "react";
import { useSelector } from "react-redux";
import { Routes, Route } from "react-router-dom";
import { RootState } from "../../redux/store";
import SettingsActions from "./SettingsActions";
import Settings from "./Settings";

// A different signed-in player starts the page afresh: no email or wait left from the last one.
const SettingsPage: React.FC = () => {
  const username = useSelector((state: RootState) => state.user.username);
  return <Settings key={username} />;
};

const SettingsRoutes: React.FC = () => {
  return (
    <Routes>
      <Route path="/verify-action" element={<SettingsActions />} />
      <Route path="/*" element={<SettingsPage />} />
    </Routes>
  );
};

export default SettingsRoutes;
