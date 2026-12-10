import React from "react";
import { Link } from "react-router-dom";
import { IoHelp } from "react-icons/io5";
import { FaWpforms } from "react-icons/fa";
import { playClickSound } from "../../utils/soundManager";

/** The question request and contact shortcuts of the main page. */
const MainpageLinks: React.FC = () => (
  <>
    <div className="icon-wrapper">
      <Link to="/question-request">
        <FaWpforms
          onClick={playClickSound}
          className="question-submit-icon"
          data-testid="submit-question"
        />
      </Link>
      <p className="hover-text question-submit-icon-text">Submit A Question</p>
    </div>

    <div className="icon-wrapper">
      <Link to="/contact">
        <IoHelp
          onClick={playClickSound}
          className="help-icon"
          data-testid="contact-us"
        />
      </Link>
      <p className="hover-text help-icon-text">Contact Us</p>
    </div>
  </>
);

export default MainpageLinks;
