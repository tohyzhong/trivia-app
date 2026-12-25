import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { setCurrency } from "../../../redux/lobbySlice";
import { setError } from "../../../redux/errorSlice";
import { api, failureOf } from "../../../utils/api";
import { itemName, type CosmeticItem, type Wardrobe } from "./shopCosmetics";

/** What the player's profile adds to the picture. */
export interface Standing {
  level?: number;
  prestige?: number;
  profilePicture?: string;
}

const LOAD_FAILED = "Could not load the cosmetics.";

/**
 * What the server holds for the account. Nothing is asked for until `active` first is true, and
 * what came stays for as long as the caller is mounted.
 */
function useWardrobe(username: string, active: boolean, skipProfile: boolean) {
  const dispatch = useDispatch();
  const [wardrobe, setWardrobe] = useState<Wardrobe>();
  const [standing, setStanding] = useState<Standing>({});
  const [failure, setFailure] = useState("");
  const asked = useRef(false);

  // The reply carries the balance, so a purchase that failed or went unanswered leaves no stale one.
  const load = useCallback(
    () =>
      api<Wardrobe & { currency: number }>("/api/shop/cosmetics", {
        fallback: LOAD_FAILED
      }).then(
        (data) => {
          setWardrobe(data);
          dispatch(setCurrency(data.currency));
          setFailure("");
        },
        (error) => setFailure(failureOf(error, LOAD_FAILED))
      ),
    [dispatch]
  );

  useEffect(() => {
    if (!active || asked.current) return;
    asked.current = true;
    load();
    // A caller that has the profile already need not have it fetched again.
    if (skipProfile) return;
    // The level and prestige only add to the picture: without them the Shop still sells.
    api<Standing>(`/api/profile/${encodeURIComponent(username)}`).then(
      (data) => setStanding(data ?? {}),
      () => setStanding({})
    );
  }, [active, load, username, skipProfile]);

  return { wardrobe, setWardrobe, standing, failure, load };
}

/** The account's catalogue and wardrobe, and the two requests that change them. */
export function useCosmetics(
  username: string,
  active: boolean,
  run: (action: () => Promise<void>) => Promise<void> | void,
  skipProfile = false
) {
  const dispatch = useDispatch();
  const currency = useSelector((state: RootState) => state.lobby.currency);
  const { wardrobe, setWardrobe, standing, failure, load } = useWardrobe(
    username,
    active,
    skipProfile
  );
  const [chosen, setChosen] = useState("");
  const [said, setSaid] = useState("");

  const change = (fallback: string, request: () => Promise<void>) =>
    run(async () => {
      try {
        await request();
      } catch (error) {
        dispatch(
          setError({
            errorMessage: failureOf(error, fallback),
            success: false
          })
        );
        // A refusal can mean the list on screen is out of date.
        await load();
      }
    });

  const buy = (item: CosmeticItem) =>
    change("Purchase failed.", async () => {
      const data = await api<{ currency: number; owned: string[] }>(
        "/api/shop/buy-cosmetic",
        { method: "POST", body: { id: item.id }, fallback: "Purchase failed." }
      );
      dispatch(setCurrency(data.currency));
      setWardrobe((was) => was && { ...was, owned: data.owned });
      dispatch(
        setError({
          errorMessage: `${itemName(item)} purchased successfully!`,
          success: true
        })
      );
    });

  /** Puts `item` on, or takes off what is worn in its slot. */
  const wear = (item: CosmeticItem, on: boolean) =>
    change("Could not change what you wear.", async () => {
      const { equipped } = await api<Pick<Wardrobe, "equipped">>(
        "/api/shop/equip-cosmetic",
        { method: "POST", body: { kind: item.kind, id: on ? item.id : null } }
      );
      setWardrobe((was) => was && { ...was, equipped });
      setSaid(`${itemName(item)} ${on ? "equipped" : "unequipped"}`);
    });

  return {
    coins: currency,
    wardrobe,
    standing,
    failure,
    chosen,
    choose: setChosen,
    said,
    buy,
    wear,
    reload: load
  };
}
