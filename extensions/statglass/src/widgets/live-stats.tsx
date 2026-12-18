// Raycast widget: one machine over the last hour. This Mac gets a new reading every second while Root Search is open; a
// machine picked in the Dashboard shows what the background check recorded, and the widget never connects to it.
import { Action, ActionPanel, Color, Icon, Widget, openCommandPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { levels } from "../alerts/problems";
import { type Level, type Metric, accentOf } from "../charts/theme";
import { percent, rate, temperature } from "../core/format";
import { type LogRow, logRow } from "../core/log";
import type { Pane } from "../core/panes";
import type { History } from "../core/history";
import type { Snapshot } from "../core/snapshot";
import { HOUR_MS, WIDGET_KEYS, type WidgetKey, ago, hourOf, keepRow, remoteGap, shortName } from "../core/widget-data";
import { isBackgroundOff } from "../store/background";
import { readJson, writeJson } from "../store/files";
import { readLog } from "../store/log-files";
import { type Latest, latest, steady } from "../store/readings";
import { THIS_MAC, type WidgetMachine, setWidgetMachine, widgetMachine } from "../store/widget-machine";
import { startRecording } from "../ui/history-pane";
import { levelText } from "../ui/launcher";
import { type Prefs, readPrefs } from "../ui/prefs";
import { useMachine } from "../ui/use-machine";
import { openCommand } from "../ui/open-command";

const OWN = "widget-hour.json";
/** The check writes once a minute. */
const LOOK_MS = 10_000;

type ChartSpec = { title: string; pane: Pane; color: Metric; max?: number; show: (v: number, p: Prefs) => string };
const SPEC: Record<WidgetKey, ChartSpec> = {
  cpu: { title: "CPU", pane: "cpu", color: "cpu", max: 100, show: percent },
  memory: { title: "Memory", pane: "memory", color: "memory", max: 100, show: percent },
  gpu: { title: "GPU", pane: "gpu", color: "gpu", max: 100, show: percent },
  rx: { title: "Download", pane: "network", color: "network", show: rate },
  tx: { title: "Upload", pane: "network", color: "network", show: rate },
  // Power's hue is plain ink: neither has a color of its own.
  temperature: { title: "Temperature", pane: "sensors", color: "power", show: (v, p) => temperature(v, p.unit) },
  disk: { title: "Disk", pane: "disk", color: "disk", max: 100, show: percent },
  battery: { title: "Battery", pane: "power", color: "power", max: 100, show: percent },
};
/** Which warning colors a chart's figure. Speeds never warn. */
const SUBJECT: Partial<Record<WidgetKey, keyof ReturnType<typeof levels>>> = {
  cpu: "cpu",
  memory: "memory",
  gpu: "gpu",
  temperature: "temperature",
  disk: "disk",
  battery: "battery",
};

type Chart = ChartSpec & { key: WidgetKey; value?: number; level: Level; points: ReturnType<typeof hourOf> };

/** The charts that have something to draw. A machine without a GPU or a battery gets fewer. */
function chartsOf(o: {
  prefs: Prefs;
  rows: LogRow[];
  s?: Snapshot;
  history?: History;
  now: number;
  live: boolean;
}): Chart[] {
  const level = o.s && levels(o.s, o.history ?? steady(o.s), o.prefs.limits);
  const current: Partial<Record<WidgetKey, number>> = o.s ? logRow(o.s) : {};
  return WIDGET_KEYS[o.prefs.widgetSet].flatMap((key) => {
    const value = current[key];
    // This Mac's reading is drawn at the right edge; a remote one is already in the log.
    const points = hourOf(o.rows, key, o.now, o.live ? value : undefined);
    // Nothing to draw, such as a Mac without a readable GPU or a battery.
    if (value === undefined && !points.length) return [];
    const subject = SUBJECT[key];
    return [{ ...SPEC[key], key, value, points, level: (subject && level?.[subject]) || "normal" }];
  });
}

/**
 * Raycast opens the widget's settings but never answers the call, so it fails after 5 s with a "timed out" toast. Waited for,
 * since an action that returns at once ends before the request is sent, but its error dropped.
 */
const openPreferences = () => openCommandPreferences().catch(() => undefined);

const openDashboard = (m: WidgetMachine, pane?: Pane) =>
  openCommand("dashboard", { machine: m.id, name: m.name, ...(pane && { pane }) });

/** Items, not a component of their own, so the card sees them as its children. */
function chartItems(o: {
  machine: WidgetMachine;
  charts: Chart[];
  prefs: Prefs;
  now: number;
  /** How long ago another machine was checked. */
  age?: string;
}) {
  const { machine, prefs, age } = o;
  // Every chart of another machine carries its icon, since a narrow card shows one chart a page. The first also names it.
  const mark = (first: boolean): Widget.Accessory[] =>
    age === undefined
      ? []
      : [
          {
            icon: { source: Icon.HardDrive, tintColor: Color.SecondaryText },
            ...(first && { text: `${shortName(machine.name)} · ${age}` }),
            tooltip: `${machine.name}, checked ${age} (every minute)`,
          },
        ];
  return o.charts.map((c, i) => (
    <Widget.Charts.Item
      key={c.key}
      id={c.key}
      title={c.title}
      points={c.points}
      start={o.now - HOUR_MS}
      end={o.now}
      min={0}
      max={c.max}
      color={{ light: accentOf(c.color, "light"), dark: accentOf(c.color, "dark") }}
      accessories={[
        ...mark(i === 0),
        ...(c.value === undefined ? [] : [levelText(c.show(c.value, prefs), c.level) as Widget.Accessory]),
      ]}
      actions={
        <ActionPanel>
          <Action title={`Open ${c.title}`} icon={Icon.Gauge} onAction={() => openDashboard(machine, c.pane)} />
        </ActionPanel>
      }
    />
  ));
}

/** The background check's log when it runs, and otherwise what this widget has noted down itself. */
function pastHour(now: number): LogRow[] {
  const log = readLog("local", now - HOUR_MS);
  const own = (readJson<LogRow[]>(OWN) ?? []).filter((r) => r.at > now - HOUR_MS);
  return log.length ? log : own;
}

function ThisMac({ prefs }: { prefs: Prefs }) {
  const [rows, setRows] = useState(() => pastHour(Date.now()));
  const { view, status } = useMachine("local", { processLimit: 5 });
  // The first reading has no rates yet.
  const s = view?.snapshot;
  const ready = !!s?.cpu.ok;
  // Every reading is offered; keepRow notes one down about once a minute, and the chart then shows it too.
  useEffect(() => {
    if (!ready || !s) return;
    const own = readJson<LogRow[]>(OWN) ?? [];
    const next = keepRow(own, logRow(s));
    if (next === own) return;
    writeJson(OWN, next);
    setRows(pastHour(s.receivedAt));
  }, [s?.receivedAt]);
  const failed = status.kind === "failed" || (status.kind === "stale" && !view);
  const now = s?.receivedAt ?? Date.now();
  const charts = useMemo(() => chartsOf({ prefs, rows, s, history: view?.history, now, live: true }), [view, rows]);

  return (
    <Widget.Charts
      isLoading={!ready && !failed}
      actions={
        <ActionPanel>
          <Action title="Open Dashboard" icon={Icon.Gauge} onAction={() => openDashboard(THIS_MAC)} />
        </ActionPanel>
      }
    >
      {failed && !ready ? null : chartItems({ machine: THIS_MAC, charts, prefs, now })}
      <Widget.EmptyState title="This Mac could not be read" subtitle="Press Return to open the Dashboard" />
    </Widget.Charts>
  );
}

type Seen = { at: number; last?: Latest; rows: LogRow[]; off: boolean };

function Remote({ machine, prefs, onLeave }: { machine: WidgetMachine; prefs: Prefs; onLeave: () => void }) {
  const [seen, setSeen] = useState<Seen>();
  useEffect(() => {
    const read = async () => {
      const at = Date.now();
      const off = await isBackgroundOff();
      setSeen({ at, off, last: latest(machine.id), rows: readLog(machine.id, at - HOUR_MS) });
    };
    read();
    const timer = setInterval(read, LOOK_MS);
    return () => clearInterval(timer);
  }, [machine.id]);

  const now = seen?.at ?? Date.now();
  const gap =
    seen && remoteGap({ name: machine.name, off: seen.off, at: seen.last?.at, failure: seen.last?.failure, now });
  const charts =
    seen && !gap
      ? chartsOf({ prefs, rows: seen.rows, s: seen.last?.snapshot, history: seen.last?.history, now, live: false })
      : [];
  const age = seen?.last ? ago(now - seen.last.at) : "";

  return (
    <Widget.Charts
      isLoading={!seen}
      actions={
        <ActionPanel>
          {gap?.start && <Action title="Turn on Background Check" icon={Icon.Clock} onAction={startRecording} />}
          <Action title="Open Dashboard" icon={Icon.Gauge} onAction={() => openDashboard(machine)} />
          <Action
            title="Show This Mac Instead"
            icon={Icon.Desktop}
            onAction={() =>
              setWidgetMachine(THIS_MAC.id).then(onLeave, (error) =>
                showFailureToast(error, { title: "Could not change the widget" }),
              )
            }
          />
          {/* The chart set is this widget's own setting. */}
          <Action title="Open Widget Preferences" icon={Icon.Gear} onAction={openPreferences} />
        </ActionPanel>
      }
    >
      {chartItems({ machine, charts, prefs, now, age })}
      <Widget.EmptyState
        title={gap?.title ?? `No charts for ${shortName(machine.name)}`}
        subtitle={gap?.subtitle ?? "Pick charts in settings or open Dashboard"}
      />
    </Widget.Charts>
  );
}

export default function LiveStats() {
  const [prefs] = useState(readPrefs);
  const [machine, setMachine] = useState<WidgetMachine>();
  useEffect(() => {
    const read = () => widgetMachine().then(setMachine);
    read();
    const timer = setInterval(read, LOOK_MS);
    return () => clearInterval(timer);
  }, []);
  if (!machine) return <Widget.Charts isLoading />;
  return machine.id === THIS_MAC.id ? (
    <ThisMac prefs={prefs} />
  ) : (
    <Remote key={machine.id} machine={machine} prefs={prefs} onLeave={() => setMachine(THIS_MAC)} />
  );
}
