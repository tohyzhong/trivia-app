import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const tokenOf = (hash: string) =>
  new URLSearchParams(hash.slice(1)).get("token");

/**
 * The `token` of a mailed link's fragment. The fragment never reaches a server log or a link
 * scanner; it is read whenever one arrives, including a link opened in a tab already on the same
 * path and query, and then dropped from the address bar, so it stays out of the browser history.
 */
export function useLinkToken(): string | null {
  const { hash, pathname, search } = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState(() => tokenOf(hash));

  // Taking the new token while rendering keeps it from lagging a render behind the address.
  const arrived = tokenOf(hash);
  if (arrived && arrived !== token) setToken(arrived);

  useEffect(() => {
    if (hash) navigate({ pathname, search }, { replace: true });
  }, [hash, pathname, search, navigate]);

  return token;
}
