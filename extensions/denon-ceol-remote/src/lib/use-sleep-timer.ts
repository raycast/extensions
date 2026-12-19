import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";
import type { DenonStatus } from "./format";
import { getControlPreferences } from "./preferences";
import { remainingMinutes, timerKey } from "./sleep-timer";

export function useSleepTimer(status?: DenonStatus | null) {
  const [deadline, setDeadline] = useState(0);
  const [minutes, setMinutes] = useState(0);

  useEffect(() => {
    if (status === null) return;
    let active = true;
    async function load() {
      const key = timerKey(await getControlPreferences());
      if (!active) return;
      if (status?.power === "standby") {
        setDeadline(0);
        await LocalStorage.removeItem(key);
        return;
      }
      const saved = await LocalStorage.getItem<number>(key);
      if (active) setDeadline(saved ?? 0);
    }
    void load().catch(() => {
      if (active) setDeadline(0);
    });
    return () => {
      active = false;
    };
  }, [status]);

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    function tick() {
      const now = Date.now();
      const left = remainingMinutes(deadline, now);
      setMinutes(left);
      if (left > 0) {
        timeout = setTimeout(tick, deadline - now - (left - 1) * 60000);
      }
    }
    tick();
    return () => clearTimeout(timeout);
  }, [deadline]);

  return { minutes, setDeadline };
}
