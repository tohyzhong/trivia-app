import { useEffect, useState } from "react";

// Storage can be blocked, and its value is whatever an earlier version or a user left there.
const getCooldownRemaining = (key: string, cooldownMs: number): number => {
  let lastTime: number;
  try {
    lastTime = parseInt(localStorage.getItem(key), 10);
  } catch {
    return 0;
  }
  if (Number.isNaN(lastTime)) return 0;
  const elapsed = Date.now() - lastTime;
  return Math.max(cooldownMs - elapsed, 0);
};

export const useCooldown = (key: string, cooldownMs: number = 60000) => {
  const [remaining, setRemaining] = useState(
    getCooldownRemaining(key, cooldownMs)
  );

  useEffect(() => {
    if (remaining <= 0) return;

    const interval = setInterval(() => {
      const newRemaining = getCooldownRemaining(key, cooldownMs);
      setRemaining(newRemaining);
      if (newRemaining <= 0) clearInterval(interval);
    }, 1000);

    return () => clearInterval(interval);
  }, [remaining, key, cooldownMs]);

  const triggerCooldown = () => {
    try {
      localStorage.setItem(key, Date.now().toString());
    } catch {
      // The cooldown still runs in this tab; it is just not remembered across reloads.
    }
    setRemaining(cooldownMs);
  };

  return { remaining, triggerCooldown };
};
