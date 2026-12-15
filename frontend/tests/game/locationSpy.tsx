import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/** Reports the router's current location, also after the component under test has left. */
export function LocationSpy({
  onLocation
}: {
  onLocation: (location: ReturnType<typeof useLocation>) => void;
}) {
  const location = useLocation();
  useEffect(() => {
    onLocation(location);
  });
  return null;
}
