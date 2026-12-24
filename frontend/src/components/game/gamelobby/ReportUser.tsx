import React, { useId, useState } from "react";
import "../../../styles/userreport.css";
import { IoClose } from "react-icons/io5";
import Spinner from "../../Spinner";
import { useBackdropClose } from "../useBackdropClose";
import { useDialogClose } from "../../../hooks/useDialogClose";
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
  const dialogRef = useDialogClose<HTMLDivElement>(() => setActive?.(false));
  const { reportSending, submit } = useReportUser(username, lobbyId, () =>
    setActive?.(false)
  );
  const titleId = useId();
  const reasonPrefix = useId();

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
        <div
          ref={dialogRef}
          className="report-content"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
        >
          <button
            type="button"
            className="report-close-button"
            aria-label="Close"
            onClick={() => setActive(false)}
          >
            <IoClose aria-hidden="true" />
          </button>
          <h2 id={titleId} className="report-header">
            Report User {username}
          </h2>
          <div className="report-reasons">
            {REPORT_TYPES.map((type, index) => (
              <div key={index} className="report-reason">
                <input
                  type="checkbox"
                  id={`${reasonPrefix}-reason-${index}`}
                  value={type}
                  onChange={handleChange}
                />
                <label htmlFor={`${reasonPrefix}-reason-${index}`}>
                  {type}
                </label>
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
