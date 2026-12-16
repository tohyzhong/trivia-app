import React from "react";
import { FaExclamation } from "react-icons/fa";

const ReportButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <span
    className="report-button"
    onClick={onClick}
    title="Report User"
    style={{ cursor: "pointer", marginLeft: "10px" }}
  >
    <FaExclamation color="red" style={{ verticalAlign: "middle" }} />
  </span>
);

export default ReportButton;
