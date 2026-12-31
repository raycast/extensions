// Single readings for the background check, which runs for a moment and then ends.
import type { Earlier } from "../alerts/problems";
import { EARLIER_MS, type WatchState, earlier } from "../alerts/watch";
import { derive } from "../core/derive";
import { type History, readingsOf, record } from "../core/history";
import { run } from "../core/proc";
import type { Sample, Snapshot } from "../core/snapshot";
import { parseHelper } from "../parsers/helper";
import type { Target } from "../remote/target";
import type { Live, Trouble } from "../sources/live";
import { localSource } from "../sources/local";
import { remoteSource } from "../sources/ssh";
import { HELPER } from "../ui/helper";
import { fileName, readJson, writeJson } from "./files";

export type Outcome = { snapshot: Snapshot } | { failure: Trouble };

/** The last reading of a machine, kept between runs of the background check. */
export type Latest = { at: number; snapshot?: Snapshot; history?: History; failure?: Trouble };
const latestFile = (id: string) => `latest-${fileName(id)}.json`;
export const latest = (id: string) => readJson<Latest>(latestFile(id));

/** What the background check has noticed so far, by machine. */
export const WATCH_FILE = "watch.json";
export const watchStates = () => readJson<Record<string, WatchState>>(WATCH_FILE) ?? {};

/** What the last background check confirmed about a machine, if it ran in the last couple of minutes. */
export function earlierFor(id: string, confirm: number, now = Date.now()): Earlier | undefined {
  const last = latest(id);
  if (!last?.snapshot || now - last.at > EARLIER_MS) return undefined;
  return earlier(readingsOf(last.snapshot), watchStates()[id], confirm, now);
}

/** Keeps the last good snapshot beside a failure. */
export function saveLatest(id: string, outcome: Outcome, history?: History): Latest {
  const at = Date.now();
  const next: Latest =
    "snapshot" in outcome
      ? { at, snapshot: outcome.snapshot, history }
      : { at, snapshot: latest(id)?.snapshot, failure: outcome.failure };
  writeJson(latestFile(id), next);
  return next;
}

type Speaker = {
  onSnapshot: (s: Snapshot) => void;
  onStatus: (s: Parameters<Parameters<typeof localSource>[0]["onStatus"]>[0]) => void;
};

/** Waits for the second snapshot, the first one with rates, and then stops the source. */
function once(start: (on: Speaker) => Live, timeoutMs: number): Promise<Outcome> {
  return new Promise((resolve) => {
    let count = 0;
    let done = false;
    const finish = (o: Outcome) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      live.stop();
      resolve(o);
    };
    const fail = (title: string, advice: string, kind: string) =>
      finish({ failure: { title, advice, kind, retry: true } });
    const timer = setTimeout(() => fail("No answer", "The machine did not answer in time.", "timeout"), timeoutMs);
    const live = start({
      onSnapshot: (snapshot) => {
        if (++count === 2) finish({ snapshot });
      },
      onStatus: (s) => {
        if (s.kind === "approval") fail("Needs your approval", "Open it in Statglass to approve it.", "approval");
        else if ((s.kind === "failed" || s.kind === "stale") && s.problem) finish({ failure: s.problem });
      },
    });
    live.start();
  });
}

const PACE = { intervalSec: 1, ticks: 3 };

export const readRemote = (target: Target, timeoutMs = 15_000): Promise<Outcome> =>
  once((on) => remoteSource({ target, allProcesses: false, pace: PACE, ...on }), timeoutMs);

type Saved = { receivedAt: number; sample: Sample };

/**
 * Reads this Mac. `who` keeps its own last sample, so CPU and network are averages since that caller's last run and need no
 * waiting. Without a recent one, two samples are taken a second apart.
 */
export async function readLocal(who: string, processes: number, maxGapMs: number): Promise<Outcome> {
  const file = `sample-${who}.json`;
  const saved = readJson<Saved>(file);
  const age = saved ? Date.now() - saved.receivedAt : Infinity;
  let before = age > 3000 && age < maxGapMs ? saved?.sample : undefined;
  const r = await run(HELPER, ["streamSamples", "1000", before ? "1" : "2", String(processes)], 12_000);
  let facts: Parameters<typeof parseHelper>[1];
  const samples: Sample[] = [];
  for (const line of r.stdout.split("\n")) {
    const parsed = parseHelper(line, facts);
    if (!parsed) continue;
    facts = parsed.facts;
    samples.push(parsed.sample);
  }
  const sample = samples[samples.length - 1];
  // The helper cannot run here. The built-in commands still give most readings.
  if (!sample) return once((on) => localSource({ helper: HELPER, processLimit: processes, pace: PACE, ...on }), 15_000);
  if (samples.length > 1) before = samples[0];
  const now = Date.now();
  // The process list is long, and the next comparison does not need it.
  writeJson(file, { receivedAt: now, sample: { ...sample, processes: { ok: false, reason: "" } } } satisfies Saved);
  return { snapshot: derive(before, sample, now, maxGapMs) };
}

/** For judging one reading that already is an average, or one that is checked again before anyone is told. */
export function steady(s: Snapshot): History {
  const start = record({}, { ...s, receivedAt: s.receivedAt - 30_000 });
  return record(start, s);
}
