import React, { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/** Shows where the router is, and hands out its navigate so a test can move inside the app. */
export default function RouterProbe({ onNavigate }) {
  const navigate = useNavigate();
  useEffect(() => {
    onNavigate(navigate);
  });
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}
