import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  LocalStorage,
  environment,
  getPreferenceValues,
} from "@raycast/api";
import { DateTime } from "luxon";
import { useEffect, useMemo, useState } from "react";

import { readAll } from "./reader";
import { stripSvg } from "./strip";
import { ZonePicker } from "./zone-picker";
import {
  cityOf,
  dayDiff,
  dayText,
  findZone,
  formats,
  isDaytime,
  localZone,
  offsetLabel,
  sunText,
  timeText,
  westToEast,
  zonesText,
  type Zone,
} from "./time";

const PINS_KEY = "pins";
const DEFAULT_PINS = ["local", "UTC"];
const TOP_KEY = "top";
const DEFAULT_TOP = "local"; // Local starts on top; "" means nothing is kept there

type Row = Zone & { pinned: boolean };

// Move every zone: ⌘ an hour, ⌥⌘ 15 minutes, ⇧⌘ a day; ] later, [ earlier.
const MOVES: { title: string; icon: Icon; keys: Keyboard.KeyModifier[]; minutes: number }[] = [
  { title: "An Hour Later", icon: Icon.ArrowRight, keys: ["cmd"], minutes: 60 },
  { title: "An Hour Earlier", icon: Icon.ArrowLeft, keys: ["cmd"], minutes: -60 },
  { title: "15 Minutes Later", icon: Icon.ChevronRight, keys: ["cmd", "opt"], minutes: 15 },
  { title: "15 Minutes Earlier", icon: Icon.ChevronLeft, keys: ["cmd", "opt"], minutes: -15 },
  { title: "A Day Later", icon: Icon.Calendar, keys: ["cmd", "shift"], minutes: 1440 },
  { title: "A Day Earlier", icon: Icon.Calendar, keys: ["cmd", "shift"], minutes: -1440 },
];

function shortcut(modifiers: Keyboard.KeyModifier[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return { modifiers, key };
}

export default function Command(props: LaunchProps<{ arguments: { input?: string } }>) {
  return <ConvertTime initial={props.fallbackText ?? props.arguments.input ?? ""} />;
}

// The whole view, starting from some text: typed, a fallback search, or a selection.
export function ConvertTime(props: { initial: string }) {
  const { clock24, order = "west" } = getPreferenceValues<{ clock24: boolean; order?: "west" | "east" | "mine" }>();
  const [search, setSearch] = useState(props.initial);
  const [shift, setShift] = useState(0); // minutes moved with the keys
  const [choice, setChoice] = useState(0); // which reading, when there's more than one
  const [pins, setPins] = useState<string[]>(DEFAULT_PINS);
  const [top, setTop] = useState<string>(DEFAULT_TOP); // the zone kept first, whatever the order
  const [tick, setTick] = useState(0);
  const [selected, setSelected] = useState<string | null>(null); // the row whose panel shows

  useEffect(() => {
    LocalStorage.getItem<string>(PINS_KEY).then((saved) => setPins(savedPins(saved)));
    LocalStorage.getItem<string>(TOP_KEY).then((saved) => {
      if (saved !== undefined) setTop(saved);
    });
    const timer = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  const changePins = (change: (current: string[]) => string[]) => {
    setPins((current) => {
      const next = change(current);
      void LocalStorage.setItem(PINS_KEY, JSON.stringify(next));
      return next;
    });
  };
  const pinZone = (iana: string) => changePins((current) => (current.includes(iana) ? current : [...current, iana]));
  const keepAtTop = (id: string) => {
    setTop(id);
    void LocalStorage.setItem(TOP_KEY, id);
  };
  // My Order: move a pinned zone one place up or down in the saved list.
  const move = (row: Row, by: -1 | 1) =>
    changePins((current) => {
      const i = current.findIndex((id) => (findZone(id)?.iana ?? id) === row.iana);
      const j = i + by;
      if (i < 0 || j < 0 || j >= current.length) return current;
      const next = [...current];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const now = useMemo(() => DateTime.utc(), [search, shift, tick]);
  const readings = readAll(search, now);
  const reading = readings[choice] ?? readings[0];
  const moment = reading?.moment.plus({ minutes: shift });
  const home = localZone();

  // Pinned zones, plus the zone the input named if it isn't pinned, in the chosen
  // order, with the kept-at-top zone first.
  const rows: Row[] = useMemo(() => {
    const zones: Row[] = [];
    for (const id of pins) {
      const zone = findZone(id);
      if (zone && !zones.some((z) => z.iana === zone.iana)) zones.push({ ...zone, pinned: true });
    }
    const named = reading?.zone;
    if (named && !zones.some((z) => z.iana === named.iana)) zones.push({ ...named, pinned: false });
    const ordered =
      !moment || order === "mine"
        ? zones
        : order === "east"
          ? westToEast(zones, moment).reverse()
          : westToEast(zones, moment);
    const first = ordered.findIndex((z) => z.id === top || z.iana === top);
    return first > 0 ? [ordered[first], ...ordered.slice(0, first), ...ordered.slice(first + 1)] : ordered;
  }, [pins, top, order, reading?.zone?.iana, moment?.toMillis()]);

  if (!reading || !moment) {
    return (
      <List
        searchText={search}
        onSearchTextChange={setSearch}
        throttle
        searchBarPlaceholder="A time, a timestamp or an epoch"
      >
        <List.EmptyView
          icon={Icon.Clock}
          title={`Can't read “${search}” as a time`}
          description="Try 1700000000, 2026-11-24T14:00Z, 3pm IST, yesterday 9am, thu 5pm ET or in 2h."
        />
      </List>
    );
  }

  const nameOf = (row: Row) => (row.id === "local" ? `Local · ${cityOf(row.iana)}` : row.label);
  const noteOf = (row: Row) => {
    const diff = dayDiff(moment, row.iana, home);
    const day = diff === 0 ? "" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} day${Math.abs(diff) > 1 ? "s" : ""}`;
    return [day, row.pinned ? "" : "Typed"].filter(Boolean).join(" · ");
  };

  const moved = shift === 0 ? "" : ` · ${shift > 0 ? "+" : "−"}${durationText(Math.abs(shift))}`;
  const backToNow = search !== "" || shift !== 0;

  return (
    <List
      isShowingDetail
      onSelectionChange={setSelected}
      searchText={search}
      onSearchTextChange={(text) => {
        setSearch(text);
        setShift(0);
        setChoice(0);
      }}
      throttle
      searchBarPlaceholder="A time, a timestamp or an epoch"
    >
      <List.Section
        title={`${shortHow(reading.how)}${moved}`}
        subtitle={readings.length > 1 ? `+${readings.length - 1} ⌘R` : undefined}
      >
        {rows.map((row) => {
          const f = formats(moment, row.iana, now);
          const day = isDaytime(row.iana, moment);
          const note = noteOf(row);
          const time = timeText(moment, row.iana, clock24);
          // Only the panel on screen gets the picture; the rest draw theirs when
          // selected. Every row drawing every zone grew with the square of the zones.
          const showing = row.iana === (rows.some((r) => r.iana === selected) ? selected : rows[0]?.iana);
          const markdown = showing
            ? `![The day in each zone](data:image/svg+xml;base64,${Buffer.from(
                stripSvg(
                  rows.map((r) => ({
                    iana: r.iana,
                    label: nameOf(r),
                    time: timeText(moment, r.iana, clock24),
                    note: noteOf(r) || undefined,
                    selected: r.iana === row.iana,
                  })),
                  moment,
                  environment.appearance === "dark",
                  clock24,
                ),
              ).toString("base64")})`
            : "";
          return (
            <List.Item
              key={row.iana}
              id={row.iana}
              icon={{ source: day ? Icon.Sun : Icon.Moon, tintColor: day ? Color.Yellow : Color.Blue }}
              title={time}
              subtitle={[nameOf(row), note].filter(Boolean).join(" · ")}
              detail={
                <List.Item.Detail
                  markdown={[
                    markdown,
                    "",
                    `### ${time} · ${f.day.split(" · ")[0]}`,
                    [
                      nameOf(row),
                      ...new Set([row.iana === row.label ? "" : row.iana, offsetLabel(moment.setZone(row.iana))]),
                      f.relative,
                    ]
                      .filter((part) => part && part !== nameOf(row).replace(/^Local · /, ""))
                      .join(" · "),
                    "",
                    [sunText(row.iana, moment, clock24), f.day.split(" · ").slice(1).join(" · ")]
                      .filter(Boolean)
                      .join(" · "),
                    "",
                    "```",
                    `ISO 8601   ${f.iso}`,
                    `UTC        ${f.isoUtc}`,
                    `Epoch      ${f.epoch}`,
                    `Epoch ms   ${f.epochMs}`,
                    `RFC 2822   ${f.rfc}`,
                    "```",
                    "",
                    `*Read as ${reading.how}*`,
                  ].join("\n")}
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action.CopyToClipboard
                      title="Copy Time"
                      content={`${dayText(moment, row.iana)}, ${time} ${nameOf(row)} (${offsetLabel(moment.setZone(row.iana))})`}
                    />
                    <Action.CopyToClipboard
                      title="Copy All Zones"
                      icon={Icon.List}
                      content={zonesText(
                        rows.map((r) => ({ iana: r.iana, name: r.id === "local" ? cityOf(r.iana) : r.label })),
                        moment,
                        clock24,
                      )}
                      shortcut={shortcut(["cmd", "shift"], "c")}
                    />
                    {[
                      { title: "Copy ISO 8601", content: f.iso, key: "i" as const },
                      { title: "Copy Epoch", content: f.epoch, key: "e" as const },
                      { title: "Copy Epoch in Milliseconds", content: f.epochMs },
                      { title: "Copy ISO 8601 in UTC", content: f.isoUtc },
                      { title: "Copy RFC 2822", content: f.rfc },
                    ].map((c) => (
                      <Action.CopyToClipboard
                        key={c.title}
                        title={c.title}
                        content={c.content}
                        shortcut={c.key && shortcut(["cmd"], c.key)}
                      />
                    ))}
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    {readings.length > 1 && (
                      <ActionPanel.Submenu
                        title="Read as…"
                        icon={Icon.QuestionMarkCircle}
                        shortcut={shortcut(["cmd"], "r")}
                      >
                        {readings.map((r, i) => (
                          <Action
                            key={r.how + i}
                            title={r.how}
                            icon={i === readings.indexOf(reading) ? Icon.CheckCircle : Icon.Circle}
                            onAction={() => {
                              setChoice(i);
                              setShift(0);
                            }}
                          />
                        ))}
                      </ActionPanel.Submenu>
                    )}
                    <Action.Push
                      title="Add Zone…"
                      icon={Icon.Plus}
                      shortcut={shortcut(["cmd"], "n")}
                      target={
                        <ZonePicker
                          pinned={pins.map((id) => findZone(id)?.iana ?? id)}
                          clock24={clock24}
                          onPin={pinZone}
                        />
                      }
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section title="Move Every Zone">
                    {MOVES.map((m) => (
                      <Action
                        key={m.title}
                        title={m.title}
                        icon={m.icon}
                        shortcut={shortcut(m.keys, m.minutes > 0 ? "]" : "[")}
                        onAction={() => setShift((s) => s + m.minutes)}
                      />
                    ))}
                    {backToNow && (
                      <Action
                        title="Back to Now"
                        icon={Icon.Clock}
                        shortcut={shortcut(["cmd"], "0")}
                        onAction={() => {
                          setSearch("");
                          setShift(0);
                        }}
                      />
                    )}
                  </ActionPanel.Section>
                  <ActionPanel.Section title="Order">
                    {row.id === top || row.iana === top ? (
                      <Action
                        title="Stop Keeping at Top"
                        icon={Icon.ArrowDown}
                        shortcut={shortcut(["cmd"], "t")}
                        onAction={() => keepAtTop("")}
                      />
                    ) : (
                      <Action
                        title={`Keep ${row.label} at Top`}
                        icon={Icon.ArrowUp}
                        shortcut={shortcut(["cmd"], "t")}
                        onAction={() => keepAtTop(row.id)}
                      />
                    )}
                    {order === "mine" && row.pinned && (
                      <>
                        <Action
                          title="Move up"
                          icon={Icon.ChevronUp}
                          shortcut={shortcut(["cmd", "opt"], "arrowUp")}
                          onAction={() => move(row, -1)}
                        />
                        <Action
                          title="Move Down"
                          icon={Icon.ChevronDown}
                          shortcut={shortcut(["cmd", "opt"], "arrowDown")}
                          onAction={() => move(row, 1)}
                        />
                      </>
                    )}
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    {row.pinned ? (
                      row.id !== "local" && (
                        <Action
                          title={`Unpin ${row.label}`}
                          icon={Icon.PinDisabled}
                          shortcut={shortcut(["cmd", "shift"], "p")}
                          onAction={() =>
                            changePins((current) => current.filter((id) => findZone(id)?.iana !== row.iana))
                          }
                        />
                      )
                    ) : (
                      <Action
                        title={`Pin ${row.label}`}
                        icon={Icon.Pin}
                        shortcut={shortcut(["cmd", "shift"], "p")}
                        onAction={() => pinZone(row.iana)}
                      />
                    )}
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

// Saved pins, or the defaults when there are none or they can't be read.
function savedPins(saved: string | undefined): string[] {
  if (!saved) return DEFAULT_PINS;
  try {
    const pins: unknown = JSON.parse(saved);
    if (Array.isArray(pins) && pins.every((id) => typeof id === "string")) return pins;
  } catch {
    // fall through to the defaults
  }
  return DEFAULT_PINS;
}

// "1h", "45m", "1d 2h"
function durationText(minutes: number): string {
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  return [days ? `${days}d` : "", hours ? `${hours}h` : "", mins ? `${mins}m` : ""].filter(Boolean).join(" ");
}

// The section header is narrow: the full "how" lives in the panel.
function shortHow(how: string): string {
  return how
    .replace(/, found in the line \(.*\)$/, "")
    .replace(/^.* \(syslog\), read as UTC/, "Syslog · UTC")
    .replace(/, read as UTC/, " · UTC")
    .replace(/, read as local time/, " · local");
}
