import React, { useState } from "react";
import "../../../styles/userreport.css";
import { IoClose } from "react-icons/io5";
import Spinner from "../../Spinner";
import { useBackdropClose } from "../useBackdropClose";
import { useReportUser } from "./useReportUser";

const REPORT_TYPES = [
  "Inappropriate Username",
  "Cheating",
  "Harassment or Abusive Communications",
  "Spam"
];

interface ReportUserProps {
  setActive?: (active: boolean) => void;
  username: string;
  lobbyId: string;
}

const ReportUser: React.FC<ReportUserProps> = ({
  username,
  setActive,
  lobbyId
}) => {
  useBackdropClose(".report-user-container-full", ".report-content", () =>
    setActive?.(false)
  );
  const { reportSending, submit } = useReportUser(username, lobbyId, () =>
    setActive?.(false)
  );

  // Handle report reason selections
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { value, checked } = event.target;
    if (checked) {
      setSelectedReasons((prev) => [...prev, value]);
    } else {
      setSelectedReasons((prev) => prev.filter((reason) => reason !== value));
    }
  };

  return (
    <div className="report-user-container-full">
      <div className="report-overlay">
        <div className="report-content">
          <IoClose
            className="report-close-button"
            onClick={() => setActive(false)}
          />
          <h2 className="report-header">Report User {username}</h2>
          <div className="report-reasons">
            {REPORT_TYPES.map((type, index) => (
              <div key={index} className="report-reason">
                <input
                  type="checkbox"
                  id={`reason-${index}`}
                  value={type}
                  onChange={handleChange}
                />
                <label htmlFor={`reason-${index}`}>{type}</label>
              </div>
            ))}
          </div>
          <button
            className={`report-send-button ${reportSending && "disabled"}`}
            onClick={() => submit(selectedReasons)}
            disabled={reportSending || selectedReasons.length === 0}
          >
            Report Player
            {reportSending && <Spinner />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReportUser;
