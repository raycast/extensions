// Readings that one pane needs, asked for only while that pane is open: on this Mac by running the script here, on another
// machine with one short SSH job each time, never inside the script that runs every second.
import { useEffect, useRef, useState } from "react";
import { type Reading, missing } from "../core/snapshot";
import { type ExtraKind, extraScript } from "../remote/extras.sh";
import { runWithInput } from "../sources/lines";
import { runRemoteScript } from "../sources/ssh";
import type { MachineRef } from "./use-machine";

/** How often each is asked for. `top` alone takes 1.5 s for the power readings. */
const EVERY_MS: Record<ExtraKind, { local: number; remote: number }> = {
  network: { local: 5_000, remote: 30_000 },
  power: { local: 5_000, remote: 15_000 },
  ports: { local: 5_000, remote: 30_000 },
  services: { local: 15_000, remote: 30_000 },
  containers: { local: 10_000, remote: 30_000 },
};

export async function readExtra<T>(
  machine: MachineRef,
  kind: ExtraKind,
  parse: (stdout: string) => Reading<T>,
): Promise<Reading<T>> {
  const script = extraScript(kind);
  if (machine === "local") {
    const r = await runWithInput("/bin/sh", ["-s"], script, 10_000);
    return parse(r.stdout);
  }
  const out = await runRemoteScript(machine, script, 25_000);
  return typeof out === "string" ? parse(out) : missing(out.title);
}

/**
 * Asks while `active`, and keeps the last answer for the row's value until another machine is chosen. A failed answer
 * never replaces a good one that is less than three rounds old, so one slow round does not empty the pane.
 */
export function useExtra<T>(
  machine: MachineRef | undefined,
  kind: ExtraKind,
  active: boolean,
  parse: (stdout: string) => Reading<T>,
): Reading<T> | undefined {
  const key = machine === undefined ? undefined : machine === "local" ? "local" : machine.id;
  const [state, setState] = useState<{ key?: string; reading: Reading<T> }>();
  // Kept apart from the state, so the same answer again draws nothing.
  const goodAt = useRef(0);
  useEffect(() => {
    if (!machine || !active) return;
    let on = true;
    let busy = false;
    const every = EVERY_MS[kind][machine === "local" ? "local" : "remote"];
    const ask = async () => {
      if (busy) return;
      busy = true;
      try {
        const reading = await readExtra(machine, kind, parse);
        if (!on) return;
        const now = Date.now();
        setState((old) => {
          const same = !!old && old.key === key;
          if (!reading.ok && old && same && old.reading.ok && now - goodAt.current < every * 3) return old;
          if (reading.ok) goodAt.current = now;
          if (old && same && JSON.stringify(old.reading) === JSON.stringify(reading)) return old;
          return { key, reading };
        });
      } finally {
        busy = false;
      }
    };
    void ask();
    const timer = setInterval(ask, every);
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [key, kind, active]);
  return state && state.key === key ? state.reading : undefined;
}
