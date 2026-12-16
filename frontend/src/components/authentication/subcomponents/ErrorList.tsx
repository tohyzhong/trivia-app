import React from "react";

/** The reasons a form was refused, one paragraph each. */
const ErrorList: React.FC<{ messages: string[] }> = ({ messages }) =>
  messages.length > 0 && (
    <div className="error-message">
      {messages.map((error, index) => (
        <p key={index}>{error}</p>
      ))}
    </div>
  );

export default ErrorList;
