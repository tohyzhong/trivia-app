import React from "react";
import { Link } from "react-router-dom";
import "../styles/back-link.css";

/** The way back shown at the top of a leaf page. */
const BackLink: React.FC<{ to: string }> = ({ to }) => (
  <Link className="back-link" to={to}>
    ← Back
  </Link>
);

export default BackLink;
