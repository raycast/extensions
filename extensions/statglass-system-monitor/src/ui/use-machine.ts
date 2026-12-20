import { environment } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CONFIRM } from "../alerts/watch";
import { type History, record } from "../core/history";
import { type View, newScales, updateScales } from "../core/panes";
import { run } from "../core/proc";
import { valueOf } from "../core/snapshot";
import type { Hello, Pace } from "../remote/collect.sh";
import type { Target } from "../remote/target";
import type { Live, Status } from "../sources/live";
import { localSource } from "../sources/local";
import { remoteSource } from "../sources/ssh";
import { earlierFor } from "../store/readings";
import { HELPER } from "./helper";
import { IS_TINYCAST } from "./launcher";
import { readPrefs } from "./prefs";
import { rememberSystem } from "./use-saved-machines";

/**
 * Tinycast needs about 9 ms of its scrolling thread for a frame, so a fast clock there makes scrolling stutter. A chart moves
 * 6 points a second, a fifth of a point per frame at 33 ms. In Raycast lines glide by themselves (`PaneDetail`), and this
 * clock runs only while a scale eases.
 */
const FRAME_MS = IS_TINYCAST ? { smooth: 16, balanced: 33 } : { smooth: 8, balanced: 16 };

/** This Mac, or a machine reached over SSH. */
export type MachineRef = "local" | Target;
export const nameOf = (m: MachineRef) => (m === "local" ? "This Mac" : m.name);

export type Machine = {
  /** Undefined until the first reading. */
  view?: View;
  status: Status;
  /** Which system a remote machine runs, and whether the helper is installed there. */
  hello?: Hello;
  /** Time between chart redraws in ms, or undefined when motion is off. */
  frameMs?: number;
  restart: () => void;
};

export type MachineOptions = {
  processLimit: number;
  pace?: Pace;
  /** True while what is shown must stay as it is. Readings go on. */
  held?: () => boolean;
  /** New readings are about to be shown. */
  onShow?: () => void;
};

/** Live readings for as long as the component is on screen. Waits while `machine` is undefined. */
export function useMachine(
  machine: MachineRef | undefined,
  { processLimit, pace, held, onShow }: MachineOptions,
): Machine {
  const prefs = useMemo(readPrefs, []);
  const [latest, setLatest] = useState<{ key: string; view: View }>();
  const [status, setStatus] = useState<Status>({ kind: "connecting" });
  const [answer, setAnswer] = useState<{ key: string; hello: Hello }>();
  const [onBattery, setOnBattery] = useState(false);
  const source = useRef<Live>(undefined);
  const ask = useRef({ held, onShow });
  ask.current = { held, onShow };
  // Only a change that affects the connection starts a new one. Renaming does not.
  const key = machine && (machine === "local" ? "local" : JSON.stringify([machine.host, machine.user, machine.port]));

  useEffect(() => {
    setLatest(undefined);
    setAnswer(undefined);
    setStatus({ kind: "connecting" });
    if (!machine || !key) return;
    let current = true;
    let history: History = {};
    const scales = newScales();
    // Read once: within half a minute the screen's own readings take over.
    const earlier = machine === "local" ? earlierFor("local", CONFIRM.local) : earlierFor(machine.id, CONFIRM.remote);
    const shared = {
      pace,
      onSnapshot: (snapshot: View["snapshot"], lagMs: number) => {
        history = record(history, snapshot);
        updateScales(scales, history, snapshot.receivedAt);
        if (ask.current.held?.()) return;
        ask.current.onShow?.();
        setLatest({
          key,
          view: {
            snapshot,
            history,
            earlier,
            scales,
            appearance: environment.appearance === "light" ? "light" : "dark",
            unit: prefs.unit,
            rows: prefs.rows,
            limits: prefs.limits,
            lagMs: prefs.motion === "off" ? 0 : lagMs,
          },
        });
      },
      onStatus: setStatus,
    };
    const live =
      machine === "local"
        ? localSource({ ...shared, helper: HELPER, processLimit })
        : remoteSource({
            ...shared,
            target: machine,
            allProcesses: processLimit > 100,
            onHello: (hello) => {
              setAnswer({ key, hello });
              rememberSystem(machine.id, hello.system);
            },
          });
    source.current = live;
    live.start();
    // A remote machine's battery says nothing about this Mac's, and this Mac is the one drawing.
    if (machine !== "local" && !pace)
      run("/usr/bin/pmset", ["-g", "ps"], 3000).then((r) => {
        if (current) setOnBattery(/Battery Power/.test(r.stdout));
      });
    // Tinycast skips this when a command closes, which is why streams are short (docs/PLAN.md).
    return () => {
      current = false;
      live.stop();
    };
  }, [key, processLimit]);

  // Right after a switch, the old machine's readings must not appear under the new name.
  const view = latest?.key === key ? latest?.view : undefined;
  const hello = answer?.key === key ? answer?.hello : undefined;
  const battery = machine === "local" ? view && valueOf(view.snapshot.battery) : undefined;
  const draining = machine === "local" ? battery && !battery.onAc : onBattery;
  const frameMs =
    prefs.motion === "off" ? undefined : FRAME_MS[prefs.motion === "smooth" && !draining ? "smooth" : "balanced"];
  const restart = useCallback(() => source.current?.restart(), []);
  return { view, status, hello, frameMs, restart };
}

/** What to say beside the machine's name. Nothing when all is well. */
export function statusText(s: Status): string | undefined {
  switch (s.kind) {
    case "connecting":
      return "Connecting";
    case "live":
      return undefined;
    case "approval":
      return "Waiting for your approval";
    case "stale": {
      if (!s.since) return s.problem ? `${s.problem.title}, trying again` : "Connecting";
      const time = new Date(s.since).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
      return `${s.problem ? `${s.problem.title}, ` : ""}${s.problem ? "no" : "No"} readings since ${time}`;
    }
    case "failed":
      return s.problem.title;
  }
}
