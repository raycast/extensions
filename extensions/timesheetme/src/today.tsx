import { Action, ActionPanel, Alert, Color, Icon, List, confirmAlert, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type { ReactNode } from "react";
import type { TimesheetEntry } from "./api/types";
import { AddEntryForm } from "./components/AddEntryForm";
import { ErrorEmptyView } from "./components/ErrorView";
import { FocusProjects } from "./components/FocusProjects";
import { FocusSubmenu } from "./components/FocusSubmenu";
import {
  earnings,
  formatClock,
  formatMinutes,
  formatMoney,
  indexProjects,
  isUnassigned,
  localDay,
  projectColor,
} from "./lib/model";
import { openInApp, runAction, tsm } from "./lib/tsm";

async function loadToday(day: string) {
  const c = tsm();
  const [sheet, hours, capture, focus, projects, customers, context] = await Promise.all([
    c.getTimesheet(day),
    c.getHoursSummary(day),
    c.getCaptureStatus(),
    c.getFocus(),
    c.getProjects(),
    c.getCustomers(),
    c.getDisplayContext(),
  ]);
  return { sheet, hours, capture, focus, projects, customers, context };
}

const STATUS: Record<string, { text: string; color: Color }> = {
  VALIDATED: { text: "Validated", color: Color.Green },
  DRAFT: { text: "Draft", color: Color.SecondaryText },
};

export default function Today() {
  const day = localDay();
  const { data, isLoading, error, revalidate } = useCachedPromise(loadToday, [day], { keepPreviousData: true });

  if (error && !data) {
    return (
      <List>
        <ErrorEmptyView error={error} onRetry={revalidate} />
      </List>
    );
  }

  const entries = (data?.sheet?.entries || [])
    .map((entry, index) => ({ entry, index })) // index = position in the stored day (PUT …/entry/{index})
    .filter(({ entry }) => entry.status !== "REJECTED")
    // By start time; entries without one (logged by hand as a duration) after the timed ones
    .sort((a, b) => (a.entry.start_time || "~").localeCompare(b.entry.start_time || "~"));
  const rows = indexProjects(data?.projects || [], data?.customers || []);
  const colorOf = (id: string | null) => projectColor(id, rows.find((p) => p.id === id)?.color);
  const ctx = data?.context;
  const capture = data?.capture;
  const focus = data?.focus;
  const closed = !!data?.sheet?.is_closed;
  const money = data ? earnings(data.sheet?.entries || [], data.projects, ctx) : 0;
  const drafts = entries.filter(({ entry }) => entry.status !== "VALIDATED" && !isUnassigned(entry)).length;

  const toggleCapture = () =>
    capture?.captureEnabled
      ? runAction("Pausing capture", () => tsm().stopCapture(), "Capture paused").then(revalidate)
      : runAction("Resuming capture", () => tsm().startCapture(), "Capture resumed").then(revalidate);

  const closeDay = async () => {
    const ok = await confirmAlert({
      title: "Close today?",
      message:
        (drafts ? `${drafts} entr${drafts > 1 ? "ies are" : "y is"} still draft. ` : "") +
        "Closing the day stops capture and keeps the timesheet as it is.",
      primaryAction: { title: drafts ? "Validate and Close" : "Close Day", style: Alert.ActionStyle.Default },
      dismissAction: { title: "Cancel" },
    });
    if (ok) await runAction("Closing the day", () => tsm().closeDay(day, true), "Day closed").then(revalidate);
  };

  const dayActions = (
    <>
      <Action.Push
        title="Add Time Entry"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<AddEntryForm navigationTitle="Add Time Entry" onAdded={revalidate} />}
      />
      <Action
        title={capture?.captureEnabled ? "Pause Capture" : "Resume Capture"}
        icon={capture?.captureEnabled ? Icon.Pause : Icon.Play}
        shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
        onAction={toggleCapture}
      />
      {focus?.active && (
        <Action
          title="End Focus"
          icon={Icon.XMarkCircle}
          onAction={() => runAction("Ending focus", () => tsm().endFocus(), "Focus ended").then(revalidate)}
        />
      )}
      {closed ? (
        <Action
          title="Reopen Day"
          icon={Icon.LockUnlocked}
          onAction={() => runAction("Reopening the day", () => tsm().reopenDay(day), "Day reopened").then(revalidate)}
        />
      ) : (
        <Action
          title="Close Day"
          icon={Icon.Lock}
          shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
          onAction={closeDay}
        />
      )}
      <Action
        title="Open in TimesheetMe"
        icon={Icon.AppWindow}
        shortcut={Keyboard.Shortcut.Common.Open}
        onAction={() => openInApp(`timesheet/${day}`)}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </>
  );

  const captureText = !capture
    ? ""
    : capture.captureEnabled && capture.withinWorkHours
      ? "Recording"
      : capture.captureEnabled && capture.workHoursOverride
        ? "Recording outside work hours"
        : capture.reason || "Paused";
  const recording = !!capture && capture.captureEnabled && (capture.withinWorkHours || capture.workHoursOverride);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search today's entries…">
      <List.Section title="Today" subtitle={data ? `${formatMinutes(data.hours?.tracked_minutes)} tracked` : undefined}>
        <List.Item
          icon={Icon.Clock}
          title="Tracked"
          subtitle={data ? `${formatMinutes(data.hours.invoiceable_minutes)} billable` : undefined}
          accessories={[
            ...(ctx ? [{ text: formatMoney(money, ctx.default_currency) }] : []),
            { text: formatMinutes(data?.hours?.tracked_minutes) },
          ]}
          actions={<ActionPanel>{dayActions}</ActionPanel>}
        />
        <List.Item
          icon={{ source: Icon.CircleFilled, tintColor: recording ? Color.Green : Color.SecondaryText }}
          title="Capture"
          subtitle={captureText}
          accessories={closed ? [{ tag: { value: "Day closed", color: Color.SecondaryText } }] : []}
          actions={
            <ActionPanel>
              {dayActions}
              {!capture?.withinWorkHours && (
                <Action
                  title="Capture Outside Work Hours"
                  icon={Icon.Moon}
                  onAction={() =>
                    runAction(
                      "Starting capture",
                      () => tsm().captureOutsideWorkHours(),
                      "Capturing outside work hours",
                    ).then(revalidate)
                  }
                />
              )}
            </ActionPanel>
          }
        />
        <List.Item
          icon={Icon.Center}
          title="Focus"
          subtitle={
            focus?.active ? `${focus.project_name}${focus.customer_name ? ` · ${focus.customer_name}` : ""}` : "Off"
          }
          accessories={focus?.active ? [{ text: `${formatMinutes(focus.remaining_minutes)} left` }] : []}
          actions={
            <ActionPanel>
              {focus?.active && (
                <Action
                  title="End Focus"
                  icon={Icon.XMarkCircle}
                  onAction={() => runAction("Ending focus", () => tsm().endFocus(), "Focus ended").then(revalidate)}
                />
              )}
              <Action.Push
                title={focus?.active ? "Focus on Another Project" : "Start Focus"}
                icon={Icon.Center}
                target={<FocusProjects navigationTitle="Focus on Project" onDone={revalidate} />}
              />
              {dayActions}
            </ActionPanel>
          }
        />
      </List.Section>

      <List.Section title="Entries" subtitle={entries.length ? `${entries.length}` : undefined}>
        {entries.map(({ entry, index }) => (
          <EntryItem
            key={index}
            entry={entry}
            index={index}
            day={day}
            color={colorOf(entry.project)}
            onChange={revalidate}
            dayActions={dayActions}
            projectActions={
              entry.project && !isUnassigned(entry) ? (
                <FocusSubmenu
                  project={{ id: entry.project, name: entry.project_name || entry.project }}
                  context={ctx}
                />
              ) : null
            }
          />
        ))}
      </List.Section>
      {!isLoading && entries.length === 0 && (
        <List.EmptyView
          icon={Icon.Clock}
          title="No entries yet today"
          description="Entries appear as TimesheetMe analyzes your captures, or add one yourself."
          actions={<ActionPanel>{dayActions}</ActionPanel>}
        />
      )}
    </List>
  );
}

function EntryItem({
  entry,
  index,
  day,
  color,
  onChange,
  dayActions,
  projectActions,
}: {
  entry: TimesheetEntry;
  index: number;
  day: string;
  color?: string;
  onChange: () => void;
  dayActions: ReactNode;
  projectActions: ReactNode;
}) {
  const start = formatClock(entry.start_time);
  const end = formatClock(entry.end_time);
  const status = STATUS[entry.status || "DRAFT"] ?? STATUS.DRAFT;
  const validated = entry.status === "VALIDATED";
  return (
    <List.Item
      icon={{ source: Icon.CircleFilled, tintColor: color || Color.SecondaryText }}
      title={entry.activity || entry.project_name || "Untitled"}
      subtitle={[entry.project_name, entry.customer_name].filter(Boolean).join(" · ")}
      keywords={[entry.project_name || "", entry.customer_name || ""]}
      accessories={[
        ...(start ? [{ text: end ? `${start}–${end}` : start }] : []),
        { text: formatMinutes(entry.duration_minutes) },
        { tag: { value: status.text, color: status.color } },
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section title={entry.project_name || undefined}>
            <Action
              title={validated ? "Mark as Draft" : "Validate"}
              icon={validated ? Icon.Pencil : Icon.CheckCircle}
              onAction={() =>
                runAction(
                  validated ? "Marking as draft" : "Validating",
                  () => tsm().setEntryStatus(day, index, validated ? "DRAFT" : "VALIDATED"),
                  validated ? "Marked as draft" : "Validated",
                ).then(onChange)
              }
            />
            <Action
              title="Open Entry in TimesheetMe"
              icon={Icon.AppWindow}
              onAction={() => openInApp(`timesheet/${day}/entry/${index}`)}
            />
            {projectActions}
            <Action.CopyToClipboard title="Copy Activity" content={entry.activity || ""} />
          </ActionPanel.Section>
          <ActionPanel.Section title="Today">{dayActions}</ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
