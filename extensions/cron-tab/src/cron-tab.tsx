import {
  Action,
  ActionPanel,
  Cache,
  Clipboard,
  Color,
  Icon,
  List,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { explain, normalizeTimeZone, presets, previewSchedule } from "./schedule";
import { dayConflictActions, QuickSchedule, runFormatter, ScheduleBuilder, useCurrentMinute } from "./schedule-builder";

const defaultComparisonZones = ["UTC", "Asia/Ho_Chi_Minh"];
const comparisonZonesKey = "comparison-time-zones";
const preferencesCache = new Cache({ namespace: "preferences" });

const localZone = normalizeTimeZone(
  Intl.DateTimeFormat().resolvedOptions().timeZone,
);
const availableZones = [
  ...new Set([
    localZone,
    ...defaultComparisonZones,
    ...Intl.supportedValuesOf("timeZone").map(normalizeTimeZone),
  ]),
];

function readComparisonZones() {
  try {
    const stored = preferencesCache.get(comparisonZonesKey);
    if (stored === undefined) return defaultComparisonZones;
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return defaultComparisonZones;
    const zones = [...new Set(parsed
      .filter((zone): zone is string => typeof zone === "string")
      .map(normalizeTimeZone)
      .filter((zone) => availableZones.includes(zone)))];
    return parsed.length === 0 || zones.length > 0 ? zones : defaultComparisonZones;
  } catch {
    return defaultComparisonZones;
  }
}

function timeZoneLabel(zone: string) {
  if (zone === "Asia/Ho_Chi_Minh") return "Vietnam";
  return (zone.split("/").pop() ?? zone).replace(/_/g, " ");
}

const scheduleTimeZoneOptions = availableZones.map((zone) => (
  <List.Dropdown.Item
    key={zone}
    value={zone}
    title={timeZoneLabel(zone)}
    keywords={[zone, timeZoneLabel(zone)]}
  />
));

function formatRunParts(date: Date, formatter: Intl.DateTimeFormat) {
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return {
    time: `${parts.hour}:${parts.minute}`,
    day: `${parts.day} ${parts.month} ${parts.year}`,
    weekday: parts.weekday,
    offset: parts.timeZoneName,
  };
}

function ComparisonTimeZones({
  zones,
  scheduleZone,
  apply,
}: {
  zones: string[];
  scheduleZone: string;
  apply: (value: string[]) => void;
}) {
  const [selection, setSelection] = useState(zones);
  const selected = new Set(selection);
  const options = [...new Set([...selection, ...availableZones])]
    .filter((zone) => zone !== scheduleZone);

  function toggle(zone: string) {
    const next = selected.has(zone)
      ? selection.filter((item) => item !== zone)
      : [...selection, zone];
    try {
      preferencesCache.set(comparisonZonesKey, JSON.stringify(next));
    } catch (error) {
      void showFailureToast(error, { title: "Could not save time zones" });
      return;
    }
    setSelection(next);
    apply(next);
  }

  return (
    <List navigationTitle="Comparison Time Zones" searchBarPlaceholder="Find a time zone…">
      <List.Section title="Enter to toggle · Esc to return">
        {options.map((zone) => (
          <List.Item
            key={zone}
            id={zone}
            title={timeZoneLabel(zone)}
            subtitle={zone !== "UTC" ? zone.replace(/_/g, " ") : undefined}
            keywords={[zone]}
            icon={selected.has(zone) ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Globe}
            accessories={selected.has(zone) ? [{ text: "Comparing" }] : undefined}
            actions={
              <ActionPanel>
                <Action
                  title={selected.has(zone) ? "Remove Time Zone" : "Add Time Zone"}
                  onAction={() => toggle(zone)}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function renderTimeZoneDetail(
  date: Date,
  formatters: { zone: string; full: Intl.DateTimeFormat }[],
  description?: string,
) {
  const [schedule, ...comparisons] = formatters;
  return (
    <List.Item.Detail
      markdown={description ? `## ${description}` : undefined}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label
            title={`Schedule · ${timeZoneLabel(schedule.zone)}`}
            text={{ value: schedule.full.format(date), color: Color.Green }}
          />
          <List.Item.Detail.Metadata.Separator />
          {comparisons.map(({ zone, full }) => (
            <List.Item.Detail.Metadata.Label
              key={zone}
              title={timeZoneLabel(zone)}
              text={full.format(date)}
            />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

async function readCronHistory(zone: string) {
  const reads = Array.from({ length: 6 }, (_, offset) => Clipboard.readText({ offset }));
  const results = await Promise.allSettled(reads);
  if (results.every((item) => item.status === "rejected")) {
    throw new Error("Could not read clipboard history");
  }

  const entries = new Map<string, string>();
  const now = new Date();
  for (const item of results) {
    if (item.status !== "fulfilled" || !item.value?.trim()) continue;
    try {
      const { input, description } = explain(item.value, zone, now);
      entries.set(input, description);
    } catch {
      // Only show entries that Crontab can preview.
    }
  }
  return Array.from(entries, ([expression, description]) => ({ expression, description }));
}

function CronClipboardHistory({
  zone,
  apply,
}: {
  zone: string;
  apply: (value: string) => void;
}) {
  const { pop } = useNavigation();
  const { data, error, isLoading } = usePromise(readCronHistory, [zone], {
    failureToastOptions: { title: "Could not read clipboard history" },
  });

  return (
    <List
      navigationTitle="Clipboard History"
      searchBarPlaceholder="Find a recent cron expression…"
      isLoading={isLoading}
    >
      {!isLoading && (data?.length ? (
        <List.Section title="Recent Schedules">
          {data.map(({ expression, description }) => (
            <List.Item
              key={expression}
              icon={Icon.Code}
              title={expression}
              subtitle={description}
              actions={
                <ActionPanel>
                  <Action
                    icon={Icon.Clipboard}
                    title="Paste Cron Expression"
                    onAction={() => {
                      apply(expression);
                      pop();
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : (
        <List.EmptyView
          icon={error ? { source: Icon.Warning, tintColor: Color.Orange } : Icon.Clipboard}
          title={error ? "Could not read clipboard history" : "No recent cron expressions"}
          description="Copy a cron expression, then paste it with ⌘V in Crontab."
        />
      ))}
    </List>
  );
}

export default function Command() {
  const [input, setInput] = useState("");
  const [zone, setZone] = useState(localZone);
  const [comparisonZones, setComparisonZones] = useState(readComparisonZones);
  const minute = useCurrentMinute();
  const preview = useMemo(() => {
    if (!input.trim()) return;
    return previewSchedule(input, zone, new Date(minute * 60000));
  }, [input, zone, minute]);
  const result = preview?.result;
  const scheduleZone = result?.zone ?? zone;
  const scheduleFormatter = useMemo(() => runFormatter(scheduleZone), [scheduleZone]);
  const comparisonFormatters = useMemo(
    () => comparisonZones
      .filter((otherZone) => otherZone !== scheduleZone)
      .map((otherZone) => ({
        zone: otherZone,
        full: runFormatter(otherZone),
      })),
    [comparisonZones, scheduleZone],
  );
  const showTimeZoneDetail = Boolean(result) && comparisonFormatters.length > 2;
  const detailFormatters = [{ zone: scheduleZone, full: scheduleFormatter }, ...comparisonFormatters];
  const comparisonSummary = showTimeZoneDetail
    ? `${comparisonFormatters.length} zones`
    : comparisonFormatters.map(({ zone }) => timeZoneLabel(zone)).join(", ") || "Off";
  const build = (
    <Action.Push
      title="Build Schedule"
      icon={Icon.Pencil}
      target={
        <ScheduleBuilder
          initialExpression={input}
          zone={zone}
          apply={setInput}
        />
      }
    />
  );
  const quickSchedule = (
    <Action.Push
      title="Quick Schedule…"
      icon={Icon.Bolt}
      target={<QuickSchedule apply={(value) => setInput(
        result?.timeZoneSuffix ? `${value} ${result.timeZoneSuffix}` : value,
      )} />}
    />
  );
  const chooseComparison = (
    <Action.Push
      title="Choose Comparison Time Zones"
      icon={Icon.Globe}
      target={
        <ComparisonTimeZones
          zones={comparisonZones}
          scheduleZone={scheduleZone}
          apply={setComparisonZones}
        />
      }
    />
  );
  const pasteFromHistory = (
    <Action.Push
      title="Paste from Clipboard History…"
      icon={Icon.Clipboard}
      target={<CronClipboardHistory zone={zone} apply={setInput} />}
    />
  );
  const actions = (
    <ActionPanel>
      {result && (
        <>
          <Action.CopyToClipboard
            title="Copy Description"
            content={result.description}
          />
          <Action.CopyToClipboard
            title="Copy Cron Expression"
            content={result.expression}
          />
          {result.timeZoneSuffix && (
            <Action.CopyToClipboard title="Copy Schedule with Time Zone" content={result.input} />
          )}
          {chooseComparison}
        </>
      )}
      {pasteFromHistory}
      {build}
      {quickSchedule}
    </ActionPanel>
  );
  return (
    <List
      filtering={false}
      isShowingDetail={showTimeZoneDetail}
      searchText={input}
      onSearchTextChange={setInput}
      searchBarPlaceholder="Paste a cron expression, e.g. */5 * * * *"
      searchBarAccessory={
        <List.Dropdown
          tooltip={result?.timeZoneSuffix
            ? `Default schedule time zone · using ${scheduleZone} from the expression`
            : "Default schedule time zone"}
          placeholder="Find a schedule time zone…"
          value={zone}
          onChange={setZone}
        >
          {scheduleTimeZoneOptions}
        </List.Dropdown>
      }
    >
      {!input.trim() ? (
        <>
          <List.Section title="Start">
            <List.Item
              icon={{ source: Icon.Clipboard, tintColor: Color.Green }}
              title="Paste from Clipboard History…"
              actions={<ActionPanel>{pasteFromHistory}</ActionPanel>}
            />
            <List.Item
              icon={Icon.Pencil}
              title="Build Schedule…"
              actions={
                <ActionPanel>
                  {build}
                  {quickSchedule}
                  {pasteFromHistory}
                </ActionPanel>
              }
            />
          </List.Section>
          <List.Section title="Presets">
            {presets.map(([name, expr]) => (
              <List.Item
                key={expr}
                icon={Icon.Repeat}
                title={name}
                accessories={[{ tag: expr }]}
                actions={
                  <ActionPanel>
                    <Action icon={Icon.Clock} title="Preview Schedule" onAction={() => setInput(expr)} />
                    {pasteFromHistory}
                    {build}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      ) : result ? (
        <>
          <List.Section title={`Schedule · ${timeZoneLabel(scheduleZone)}`}>
            <List.Item
              icon={{ source: Icon.Clock, tintColor: Color.Green }}
              title={result.description}
              accessories={result.timeZoneSuffix && !showTimeZoneDetail
                ? [{ tag: result.timeZoneSuffix, tooltip: `Time zone from the expression · ${scheduleZone}` }]
                : undefined}
              actions={actions}
              detail={showTimeZoneDetail
                ? renderTimeZoneDetail(result.dates[0], detailFormatters, result.description)
                : undefined}
            />
            <List.Item
              icon={Icon.Globe}
              title="Compare Time Zones…"
              subtitle={comparisonSummary}
              actions={
                <ActionPanel>
                  {chooseComparison}
                  {pasteFromHistory}
                </ActionPanel>
              }
              detail={showTimeZoneDetail
                ? renderTimeZoneDetail(result.dates[0], detailFormatters)
                : undefined}
            />
          </List.Section>
          <List.Section title="Next 5 Runs">
            {result.dates.map((date, runIndex) => {
              const id = `run-${date.toISOString()}`;
              const scheduled = formatRunParts(date, scheduleFormatter);
              const accessories = showTimeZoneDetail ? undefined : comparisonFormatters.map(
                ({ zone, full }, index) => {
                  const comparison = formatRunParts(date, full);
                  const day = comparison.day === scheduled.day ? "" : ` · ${comparison.day}`;
                  return {
                    tag: {
                      value: `${comparison.time} ${timeZoneLabel(zone)}${day}`,
                      color: index === 0 ? Color.Blue : Color.Purple,
                    },
                    tooltip: `${zone} · ${full.format(date)}`,
                  };
                },
              );
              return (
                <List.Item
                  key={id}
                  id={id}
                  icon={{ source: Icon.Clock, tintColor: runIndex === 0 ? Color.Green : Color.SecondaryText }}
                  title={scheduled.time}
                  subtitle={`${scheduled.weekday}, ${scheduled.day} · ${scheduled.offset}`}
                  accessories={accessories}
                  actions={actions}
                  detail={showTimeZoneDetail
                    ? renderTimeZoneDetail(date, detailFormatters)
                    : undefined}
                />
              );
            })}
          </List.Section>
        </>
      ) : (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          title="Cannot preview this schedule"
          description={preview?.error}
          actions={
            <ActionPanel>
              {dayConflictActions(preview?.dayConflict, setInput)}
              {build}
              {pasteFromHistory}
              {quickSchedule}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
