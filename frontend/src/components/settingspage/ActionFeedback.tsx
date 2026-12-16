import React, { useEffect, useRef } from "react";

const ActionFeedback: React.FC<{
  message: string | string[];
  failed: boolean;
}> = ({ message, failed }) => {
  const lines = Array.isArray(message) ? message : [message];
  const shown = lines.filter(Boolean);
  const region = useRef<HTMLDivElement>(null);

  // The button that was pressed is gone: the result is where the keyboard player's place moves to.
  useEffect(() => {
    if (shown.length) region.current?.focus();
  }, [message, shown.length]);

  const paragraphs = (className: string) =>
    shown.map((msg, index) => (
      <p className={className} key={index}>
        {msg}
      </p>
    ));

  return (
    <div ref={region} tabIndex={-1}>
      {/* Two regions that are always on the page: a screen reader announces text put into a region it already knows. */}
      <div role="status">{!failed && paragraphs("settings-success")}</div>
      <div role="alert">{failed && paragraphs("error")}</div>
    </div>
  );
};

export default ActionFeedback;
