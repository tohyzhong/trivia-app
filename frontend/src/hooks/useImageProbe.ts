import { useEffect, useState } from "react";

const PROBE_DELAY_MS = 300;

/**
 * Whether the address loads as an image: null while unknown (empty, being typed, or loading).
 * The address is loaded once typing pauses, and an earlier address's answer is dropped.
 */
export const useImageProbe = (url: string) => {
  const address = url.trim();
  // The answer carries its address, so an edited address has no verdict without a reset.
  const [verdict, setVerdict] = useState<{ address: string; ok: boolean }>();

  useEffect(() => {
    if (!address) return;

    let img: HTMLImageElement | undefined;
    const timer = setTimeout(() => {
      img = new Image();
      img.onload = () => setVerdict({ address, ok: true });
      img.onerror = () => setVerdict({ address, ok: false });
      img.src = address;
    }, PROBE_DELAY_MS);

    return () => {
      clearTimeout(timer);
      if (img) {
        img.onload = null;
        img.onerror = null;
      }
    };
  }, [address]);

  return address && verdict?.address === address ? verdict.ok : null;
};
