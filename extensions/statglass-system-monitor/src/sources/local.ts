// This Mac: the Swift helper, or built-in commands when the helper cannot run.
import { FrameReader } from "../core/frames";
import { type HelperFacts, parseHelper } from "../parsers/helper";
import { type MacosFacts, parseMacos } from "../parsers/macos";
import { macosScript } from "../remote/macos.sh";
import type { Pace } from "../remote/collect.sh";
import { streamLines } from "./lines";
import { type Handlers, Live, type Status } from "./live";
import type { Snapshot } from "../core/snapshot";

/** Streams are short because Tinycast never stops them when a command closes. See docs/PLAN.md. */
const HELPER_PACE: Pace = { intervalSec: 1, ticks: 20 };
const SCRIPT_PACE: Pace = { intervalSec: 2, ticks: 15 };

export type LocalOptions = {
  helper: string;
  processLimit: number;
  /** Slower readings, for a list of machines. */
  pace?: Pace;
  /** `lagMs` is how far charts have to run behind, so the next reading is known before it slides into view. */
  onSnapshot: (s: Snapshot, lagMs: number) => void;
  onStatus: (s: Status) => void;
};

export function localSource(o: LocalOptions): Live {
  let helperFacts: HelperFacts | undefined;
  let macFacts: MacosFacts | undefined;
  let useScript = false;
  const helperPace = o.pace ?? HELPER_PACE;
  const scriptPace = o.pace ?? SCRIPT_PACE;

  const openHelper = (on: Handlers) => {
    let seen = false;
    const args = ["streamSamples", helperPace.intervalSec * 1000, helperPace.ticks, o.processLimit].map(String);
    return streamLines(o.helper, args, undefined, {
      line: (line) => {
        const r = parseHelper(line, helperFacts);
        if (!r) return;
        seen = true;
        helperFacts = r.facts;
        on.sample(r.sample);
      },
      end: (code, stderr) => {
        // It never spoke, so it cannot run here. The built-in commands still give most readings.
        if (!seen) useScript = true;
        const advice = stderr.split("\n").pop()?.slice(0, 160) || `The helper stopped with code ${code ?? "unknown"}.`;
        on.end({ title: "Helper stopped", advice, kind: "helper", retry: true });
      },
    });
  };

  const openScript = (on: Handlers) => {
    const reader = new FrameReader();
    return streamLines("/bin/sh", ["-s"], macosScript({ ...scriptPace, allProcesses: o.processLimit > 100 }), {
      line: (line) => {
        const frame = reader.push(line);
        if (!frame) return;
        const r = parseMacos(frame, macFacts);
        macFacts = r.facts;
        on.sample(r.sample);
      },
      end: (code, stderr) => {
        const advice = stderr.split("\n").pop()?.slice(0, 160) || `Stopped with code ${code ?? "unknown"}.`;
        on.end({ title: "Readings stopped", advice, kind: "script", retry: true });
      },
    });
  };

  return new Live({
    open: (on) =>
      useScript ? { ...openScript(on), ticks: scriptPace.ticks } : { ...openHelper(on), ticks: helperPace.ticks },
    stallMs: 5000 + (o.pace?.intervalSec ?? 1) * 1000,
    startMs: 15_000,
    onSnapshot: (s) => o.onSnapshot(s, useScript ? scriptPace.intervalSec * 1000 + 1200 : 1200),
    onStatus: o.onStatus,
  });
}
