import { useEffect, useRef, useState } from "react";
import { run } from "../core/proc";
import type { Process } from "../core/snapshot";
import { type AppTraffic, NETTOP_ARGS, parseNettop } from "../parsers/nettop";

/** Traffic per app, read only while `active`, because each reading takes two seconds. */
export function useAppTraffic(active: boolean, processes: Process[] | undefined): AppTraffic[] | undefined {
  const [apps, setApps] = useState<AppTraffic[]>();
  const known = useRef(processes);
  known.current = processes;
  useEffect(() => {
    if (!active) return;
    let on = true;
    (async () => {
      while (on) {
        const r = await run("/usr/bin/nettop", NETTOP_ARGS, 10_000);
        if (!on) return;
        if (r.code === 0) setApps(parseNettop(r.stdout, known.current));
        else await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    })();
    return () => {
      on = false;
      setApps(undefined);
    };
  }, [active]);
  return apps;
}
