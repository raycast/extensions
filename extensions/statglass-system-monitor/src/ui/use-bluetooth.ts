import { useEffect, useState } from "react";
import { run } from "../core/proc";
import { type Reading, REASON, missing, ok } from "../core/snapshot";
import { BLUETOOTH_COMMANDS, type Bluetooth, parseBluetooth } from "../parsers/bluetooth";

export async function readBluetooth(): Promise<Reading<Bluetooth>> {
  const [profiler, ioreg, pmset] = await Promise.all(BLUETOOTH_COMMANDS.map(([file, args]) => run(file, args, 10_000)));
  const found = parseBluetooth(profiler.stdout, ioreg.stdout, pmset.stdout);
  return found ? ok(found) : missing(REASON.unreadable);
}

/** Batteries move slowly, and the three commands cost about 0.1 s of CPU, so they run once a minute. On the pane itself a
 * device that has just connected should show up soon. */
const EVERY_MS = { seen: 10_000, listed: 60_000 };

export function useBluetooth(wanted: boolean, selected: boolean): Reading<Bluetooth> | undefined {
  const [state, setState] = useState<Reading<Bluetooth>>();
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    const read = () =>
      readBluetooth().then((next) => {
        if (!on) return;
        // The same readings must not cause a new drawing.
        setState((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
      });
    read();
    const timer = setInterval(read, selected ? EVERY_MS.seen : EVERY_MS.listed);
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [wanted, selected]);
  return state;
}
