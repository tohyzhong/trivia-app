import React from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams
} from "react-router-dom";
import { useSelector } from "react-redux";
import type { RootState } from "../../redux/store";
import DailyArchive from "./DailyArchive";
import DailyPage from "./DailyPage";

// The date in a link is typed by whoever made it and goes into an API path: only a date passes.
const DatedPuzzle: React.FC = () => {
  const { date = "" } = useParams();
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? (
    <DailyPage day={date} />
  ) : (
    <Navigate to="/daily" replace />
  );
};

const DailyRoutes: React.FC = () => {
  // Opening the same address again, as after midnight, reads the puzzle afresh.
  const { key } = useLocation();
  const signedIn = useSelector((state: RootState) => !!state.user.username);
  // A session that has just ended is sent to sign in after a render: nothing is read first.
  if (!signedIn) return null;

  return (
    <Routes>
      <Route index element={<DailyPage key={key} day="today" />} />
      <Route path="/archive" element={<DailyArchive />} />
      <Route path="/:date" element={<DatedPuzzle key={key} />} />
      <Route path="*" element={<Navigate to="/daily" replace />} />
    </Routes>
  );
};

export default DailyRoutes;
