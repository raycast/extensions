// Shared by the two widgets: the saved cities, a clock that ticks each minute, and the Open action.
import { launchCommand, LaunchType } from "@raycast/api";
import { useEffect, useState } from "react";
import { loadState, type SavedCity } from "./clock";

export const openWorldClock = () => launchCommand({ name: "index", type: LaunchType.UserInitiated });

/** Re-render at the top of every minute, so the times tick over with the system clock. */
export function useMinuteTick() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(
      () => {
        setNow(new Date());
        interval = setInterval(() => setNow(new Date()), 60_000);
      },
      60_000 - (Date.now() % 60_000) + 50,
    );
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, []);
  return now;
}

export function useSavedState() {
  const [state, setState] = useState<{ cities: SavedCity[]; primaryKey?: string } | undefined>();
  useEffect(() => {
    loadState().then(setState);
  }, []);
  return state;
}
