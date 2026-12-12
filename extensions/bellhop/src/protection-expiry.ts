import { useEffect } from "react";

/** Re-read each open list at the next protection boundary, without polling. */
export function useProtectionExpiry(
  until: number | undefined,
  revalidate: () => void,
): void {
  useEffect(() => {
    if (until === undefined || !Number.isFinite(until)) return;
    const timer = setTimeout(
      revalidate,
      Math.min(2147483647, Math.max(0, until - Date.now() + 100)),
    );
    return () => clearTimeout(timer);
  }, [until, revalidate]);
}
