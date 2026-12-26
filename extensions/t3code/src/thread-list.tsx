import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { NewThreadForm } from "./new-thread.js";
import {
  desktopLink,
  loadAllThreads,
  settleThread,
  unsettleThread,
  type Settings,
  type ThreadWithProject,
} from "./t3.js";

type Row = ThreadWithProject;

function needsInput(row: Row) {
  return !row.settled && (row.waitingForInput || row.status === "needs_input");
}

function active(row: Row) {
  return (
    !row.settled &&
    !needsInput(row) &&
    [
      "preparing",
      "queued",
      "starting",
      "running",
      "waiting",
      "pending",
    ].includes(row.status)
  );
}

function readyToSettle(row: Row) {
  return (
    !row.settled &&
    !needsInput(row) &&
    ["completed", "failed", "interrupted", "cancelled", "rolled_back"].includes(
      row.status,
    )
  );
}

function formatElapsed(
  startedAt: string | null | undefined,
  now: number,
): string {
  if (!startedAt) return "Working";
  const startedMs = Date.parse(startedAt);
  if (Number.isNaN(startedMs)) return "Working";
  const totalSeconds = Math.max(0, Math.floor((now - startedMs) / 1000));
  if (totalSeconds < 60) return `Working ${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds > 0
      ? `Working ${minutes}m ${seconds}s`
      : `Working ${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes > 0
    ? `Working ${hours}h ${remainingMinutes}m`
    : `Working ${hours}h`;
}

function statusPresentation(
  row: Row,
  now: number,
): {
  label: string;
  color: Color | undefined;
  icon: List.Item.Props["icon"];
} {
  if (row.settled) {
    return {
      label: "Settled",
      color: undefined,
      icon: { source: Icon.Check, tintColor: Color.SecondaryText },
    };
  }
  if (needsInput(row)) {
    return {
      label: "Needs Input",
      color: Color.Orange,
      icon: { source: Icon.ExclamationMark, tintColor: Color.Orange },
    };
  }
  if (active(row)) {
    return {
      label: formatElapsed(row.runStartedAt, now),
      color: Color.Blue,
      icon: { source: "working-circle.svg", tintColor: Color.Blue },
    };
  }
  if (row.status === "completed") {
    return {
      label: "Ready to Settle",
      color: Color.Green,
      icon: { source: Icon.CheckCircle, tintColor: Color.Green },
    };
  }
  if (row.status === "failed") {
    return {
      label: "Failed",
      color: Color.Red,
      icon: { source: Icon.XMarkCircle, tintColor: Color.Red },
    };
  }
  if (row.status === "interrupted" || row.status === "cancelled") {
    return {
      label: row.status === "interrupted" ? "Interrupted" : "Cancelled",
      color: Color.Orange,
      icon: { source: Icon.Pause, tintColor: Color.Orange },
    };
  }
  return {
    label: row.status.replace(/[_-]/g, " "),
    color: undefined,
    icon: Icon.Message,
  };
}

export function ThreadList() {
  const [rows, setRows] = useState<Row[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const updating = useRef(new Set<string>());
  const hasRunning = rows.some(active);

  useEffect(() => {
    if (!hasRunning) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [hasRunning]);

  useEffect(() => {
    let stopped = false;
    let next: ReturnType<typeof setTimeout> | undefined;

    async function load() {
      try {
        const settings = getPreferenceValues<Settings>();
        const { threads, errors: failures } = await loadAllThreads(settings);
        if (stopped) return;
        setRows(threads);
        setErrors(failures);
      } catch (error) {
        if (!stopped) setErrors([String(error).replace(/^Error: /, "")]);
      } finally {
        if (!stopped) {
          setLoading(false);
          next = setTimeout(() => void load(), 15_000);
        }
      }
    }

    setLoading(true);
    void load();
    return () => {
      stopped = true;
      clearTimeout(next);
    };
  }, [refresh]);

  const refreshAction = () => setRefresh((value) => value + 1);

  async function toggleSettled(row: Row, settle: boolean) {
    if (updating.current.has(row.threadId)) return;
    updating.current.add(row.threadId);
    try {
      const settings = getPreferenceValues<Settings>();
      if (settle) {
        await settleThread(settings, row.project, row.threadId);
      } else {
        await unsettleThread(settings, row.project, row.threadId);
      }
      setRows((current) =>
        current.map((entry) =>
          entry.threadId === row.threadId
            ? { ...entry, settled: settle }
            : entry,
        ),
      );
      refreshAction();
      await showToast({
        style: Toast.Style.Success,
        title: settle ? "Thread Settled" : "Thread Restored",
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: settle ? "Could Not Settle Thread" : "Could Not Unsettle Thread",
        message: String(error).replace(/^Error: /, ""),
      });
    } finally {
      updating.current.delete(row.threadId);
    }
  }

  function listItem(row: Row) {
    const local = desktopLink(row.link);
    const presentation = statusPresentation(row, now);
    const updatedAt = new Date(row.updatedAt);
    return (
      <List.Item
        key={row.threadId}
        title={row.title || "Untitled Thread"}
        subtitle={row.project.name}
        keywords={[
          row.project.name,
          row.model ?? "",
          presentation.label,
          row.status,
          ...(row.pinned ? ["pinned"] : []),
        ]}
        icon={presentation.icon}
        accessories={[
          ...(Number.isNaN(updatedAt.getTime())
            ? []
            : [{ date: updatedAt, tooltip: "Last updated" }]),
          {
            tag: {
              value: presentation.label,
              color: presentation.color,
            },
          },
        ]}
        actions={
          <ActionPanel>
            {local && <Action.Open title="Open in T3 Code" target={local} />}
            {!row.settled && !active(row) && (
              <Action
                title="Settle Thread"
                icon={Icon.Checkmark}
                shortcut={Keyboard.Shortcut.Common.Save}
                onAction={() => toggleSettled(row, true)}
              />
            )}
            {row.settled && (
              <Action
                title="Unsettle Thread"
                icon={Icon.Undo}
                shortcut={Keyboard.Shortcut.Common.Save}
                onAction={() => toggleSettled(row, false)}
              />
            )}
            {row.link.startsWith("https://") && (
              <Action.OpenInBrowser
                title="Open Thread in Browser"
                url={row.link}
              />
            )}
            <Action.Push
              title="New Thread"
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              target={
                <NewThreadForm
                  initialProjectPath={row.project.path}
                  onCreated={refreshAction}
                />
              }
            />
            {row.link && (
              <Action.CopyToClipboard
                title="Copy Thread Link"
                content={row.link}
              />
            )}
            <Action.CopyToClipboard
              title="Copy Thread ID"
              content={row.threadId}
            />
            <Action
              title="Refresh Threads"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refreshAction}
            />
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
    );
  }

  const pinnedRows = rows.filter((row) => Boolean(row.pinned));
  const runningRows = rows.filter((row) => !row.pinned && active(row));
  const inputRows = rows.filter((row) => !row.pinned && needsInput(row));
  const readyRows = rows.filter((row) => !row.pinned && readyToSettle(row));
  const otherRows = rows.filter(
    (row) =>
      !row.pinned && !active(row) && !needsInput(row) && !readyToSettle(row),
  );
  const visibleCount = rows.length;

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search by thread title, project, or model…"
    >
      <List.EmptyView
        icon={errors.length ? Icon.ExclamationMark : Icon.Message}
        title={
          loading
            ? "Loading Threads…"
            : errors.length
              ? "Could Not Load Threads"
              : "No Matching Threads"
        }
        description={!loading && !visibleCount ? errors[0] : undefined}
        actions={
          <ActionPanel>
            <Action.Push
              title="New Thread"
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              target={<NewThreadForm onCreated={refreshAction} />}
            />
            <Action
              title="Refresh Threads"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refreshAction}
            />
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
      <List.Section title="Pinned">{pinnedRows.map(listItem)}</List.Section>
      <List.Section title="Running">{runningRows.map(listItem)}</List.Section>
      <List.Section title="Needs Input">{inputRows.map(listItem)}</List.Section>
      <List.Section title="Ready to Settle">
        {readyRows.map(listItem)}
      </List.Section>
      <List.Section title="Settled">{otherRows.map(listItem)}</List.Section>
      {visibleCount > 0 && errors.length > 0 && (
        <List.Section title="Projects That Could Not Load">
          {errors.map((error, index) => (
            <List.Item
              key={index}
              title={error}
              icon={Icon.ExclamationMark}
              actions={
                <ActionPanel>
                  <Action
                    title="Open Extension Preferences"
                    icon={Icon.Gear}
                    onAction={openExtensionPreferences}
                  />
                  <Action
                    title="Refresh Threads"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={refreshAction}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
