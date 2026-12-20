import { LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import type { DenonStatus } from "./format";
import { getControlPreferences } from "./preferences";
import { remainingMinutes, timerKey } from "./sleep-timer";

async function loadDeadline(status?: DenonStatus | null) {
  const key = timerKey(await getControlPreferences());
  if (status?.power === "standby") {
    await LocalStorage.removeItem(key);
    return 0;
  }
  return (await LocalStorage.getItem<number>(key)) ?? 0;
}

export function useSleepTimer(status?: DenonStatus | null) {
  const { data: deadline = 0, mutate } = usePromise(loadDeadline, [status], {
    execute: status !== null,
    failureToastOptions: { title: "Could not load sleep timer estimate" },
  });
  const [minutes, setMinutes] = useState(0);

  // The receiver write has already succeeded. Invalidate any older pending read.
  const setDeadline = useCallback(
    (value: number) => {
      void mutate(undefined, {
        optimisticUpdate: () => value,
        shouldRevalidateAfter: false,
      });
    },
    [mutate],
  );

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
