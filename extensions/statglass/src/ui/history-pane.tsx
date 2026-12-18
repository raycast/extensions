// The History row of the Dashboard: what the background check wrote down for one machine.
import { Action, Icon, LaunchType, List, Toast, launchCommand, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { RANGE, RANGES, type Range, historyCard, when } from "../charts/history";
import { detailsCard } from "../charts/details";
import { blockedCard } from "../charts/notice";
import { type Appearance, chartTheme } from "../charts/theme";
import type { LogRow } from "../core/log";
import { isBackgroundOff, setBackground } from "../store/background";
import { type PastAlert, pastAlerts, readLog } from "../store/log-files";
import { IS_TINYCAST } from "./launcher";

const SHOW: Record<Range, string> = {
  hour: "Show Last Hour",
  day: "Show Last 24 Hours",
  week: "Show Last 7 Days",
};

/** Longer than a few missed checks: the background check is off, or this Mac slept. */
const STOPPED_MS = 10 * 60_000;

export type Past = {
  range: Range;
  setRange: (r: Range) => void;
  rows: LogRow[];
  alerts: PastAlert[];
  now: number;
  /** When the last line was written, or nothing if there is none. */
  last?: number;
  recording: boolean;
  /** Turned off by the user. */
  off: boolean;
  setOff: (off: boolean) => void;
};

/** Reads the files again every minute, and only while the row is selected. */
export function usePast(machine: string | undefined, active: boolean): Past {
  const [range, setRange] = useState<Range>("day");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [active, machine]);
  const { rows, alerts } = useMemo(() => {
    if (!active || !machine) return { rows: [], alerts: [] };
    const since = now - RANGE[range].ms;
    return { rows: readLog(machine, since), alerts: pastAlerts(machine, since) };
  }, [machine, active, range, now]);
  const [off, setOff] = useState(false);
  useEffect(() => {
    if (active) isBackgroundOff().then(setOff);
  }, [active, now]);
  const last = rows[rows.length - 1]?.at;
  const recording = !off && last !== undefined && now - last < STOPPED_MS;
  return { range, setRange, rows, alerts, now, last, recording, off, setOff };
}

export async function startRecording() {
  try {
    await launchCommand({ name: "check-problems", type: LaunchType.UserInitiated });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not start check",
      message: "Run Check for Problems",
    });
  }
}

/** The launcher keeps starting it every minute; each run then ends at once. */
export async function stopRecording() {
  try {
    await setBackground(false);
  } catch (error) {
    await showFailureToast(error, { title: "Could not turn off background check" });
    return;
  }
  await showToast({
    style: Toast.Style.Success,
    title: "Background check off",
    message: "History and alerts paused",
  });
}

type DetailProps = { past: Past; name: string; appearance: Appearance; unit: "c" | "f" };

export function HistoryDetail({ past, name, appearance, unit }: DetailProps) {
  const { rows, alerts, range, now, last, recording } = past;
  const markdown = useMemo(() => {
    const t = chartTheme(appearance);
    const mode = IS_TINYCAST ? "unnamed" : undefined;
    const main = historyCard(t, { rows, range, now, unit });
    if (!main)
      return blockedCard(t, {
        kind: "helper",
        // Tinycast never runs background commands, so there it would stay empty for good.
        title: IS_TINYCAST ? "History is Raycast only" : "No history yet",
        advice: IS_TINYCAST
          ? "Tinycast does not run background checks, so history and alerts work only in Raycast."
          : `The background check logs a reading every minute and alerts on problems. Press Return to turn it on.`,
      }).image(0, mode);
    const list = detailsCard(chartTheme(appearance, "power"), [
      ...(recording || !last ? [] : [{ heading: "Not recording" }, { title: "Last reading", text: when(last, now) }]),
      { heading: "Alerts" },
      ...(alerts.length
        ? alerts.slice(0, 12).map((a) => ({ title: a.title, text: when(a.at, now) }))
        : [{ title: "None in this time", text: "" }]),
    ]);
    return [main.image(0, mode), list?.image(0, mode)].filter(Boolean).join("\n\n");
  }, [rows, alerts, range, now, name, appearance, unit, recording]);
  return <List.Item.Detail markdown={markdown} />;
}

/** Return moves on to the next range. Without any history, it starts the background check. */
export function HistoryActions({ past }: { past: Past }) {
  const { range, setRange, recording, setOff } = past;
  const others = [...RANGES, ...RANGES].slice(RANGES.indexOf(range) + 1, RANGES.indexOf(range) + RANGES.length);
  const start = (
    <Action
      title="Turn on Background Check"
      icon={Icon.Clock}
      onAction={async () => {
        await startRecording();
        setOff(false);
      }}
    />
  );
  const stop = (
    <Action
      title="Turn off Background Check"
      icon={Icon.XMarkCircle}
      onAction={async () => {
        await stopRecording();
        setOff(true);
      }}
    />
  );
  return (
    <>
      {!recording && !IS_TINYCAST && start}
      {others.map((r) => (
        <Action key={r} title={SHOW[r]} icon={Icon.LineChart} onAction={() => setRange(r)} />
      ))}
      {recording && stop}
    </>
  );
}
