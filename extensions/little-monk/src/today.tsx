import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List, Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { completeTask } from "./lib/api";
import { PRICING_URL } from "./lib/config";
import { computeDeepWorkTimer, formatDurationMinutes, formatShortTime } from "./lib/format";
import { clearStoredTokens } from "./lib/oauth";
import { useSnapshot } from "./lib/use-snapshot";
import { OpenLittleMonkAction, safeLaunchCommand } from "./lib/widget-helpers";

interface TodayLaunchContext {
  selectedId?: string;
}

export default function TodayCommand(props: LaunchProps<{ launchContext?: TodayLaunchContext }>) {
  const { snapshot, status, errorMessage, isLoading, useNativeApp, refresh, signInAndRefresh } = useSnapshot({
    refreshIntervalMs: 0,
  });
  const [selectedId, setSelectedId] = useState<string | undefined>(props.launchContext?.selectedId);
  const appliedLaunchSelection = useRef(false);

  useEffect(() => {
    const requested = props.launchContext?.selectedId;
    if (!requested || appliedLaunchSelection.current || !snapshot) return;
    setSelectedId(requested);
    appliedLaunchSelection.current = true;
  }, [props.launchContext?.selectedId, snapshot]);

  async function toggleDone(taskId: string, title: string, done: boolean) {
    try {
      await completeTask(taskId, done);
      await showToast({
        style: Toast.Style.Success,
        title: done ? "Marked done" : "Reopened task",
        message: title,
      });
      await refresh();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't update task" });
    }
  }

  async function handleSignOut() {
    try {
      await clearStoredTokens();
      await showToast({ style: Toast.Style.Success, title: "Signed out of Little Monk" });
      await refresh();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't sign out" });
    }
  }

  if (status === "signed_out") {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.Person}
          title="Sign in to Little Monk"
          description="Connect your Little Monk Pro account to see today's plan and captured tasks."
          actions={
            <ActionPanel>
              <Action title="Sign in to Little Monk" icon={Icon.Person} onAction={signInAndRefresh} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (status === "pro_required") {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.Star}
          title="Little Monk Pro Required"
          description={errorMessage ?? "Cloud sync, web access, and Raycast require Little Monk Pro."}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="View Little Monk Pro" url={PRICING_URL} icon={Icon.Star} />
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
              <Action title="Log out" icon={Icon.Logout} onAction={handleSignOut} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (status === "error" && !snapshot) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't Load Little Monk"
          description={errorMessage ?? "Check your connection and try again."}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
              <Action title="Log out" icon={Icon.Logout} onAction={handleSignOut} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const running = snapshot?.running ?? null;
  const runningTimer = running ? computeDeepWorkTimer(running) : null;
  const todayItems = snapshot?.todayItems ?? [];
  const capturedTasks = snapshot?.capturedTasks ?? [];
  const stones = snapshot?.stones;
  const offersClose = stones !== undefined && (stones.doingCount >= 2 || new Date().getHours() >= 18);

  const commonActions = (
    <ActionPanel.Section title="Little Monk">
      <Action
        title="Add Task"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        onAction={() => safeLaunchCommand("add-task", "Couldn't open Add Task")}
      />
      <Action
        title="Quick Capture"
        icon={Icon.Document}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "n" },
          Windows: { modifiers: ["ctrl", "shift"], key: "n" },
        }}
        onAction={() => safeLaunchCommand("quick-capture", "Couldn't open Quick Capture")}
      />
      <Action
        title="Saved Quotes"
        icon={Icon.QuotationMarks}
        onAction={() => safeLaunchCommand("saved-quotes", "Couldn't open Saved Quotes")}
      />
      <OpenLittleMonkAction title="Open Today" destination={{ kind: "today" }} useNativeApp={useNativeApp} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      <Action title="Log out" icon={Icon.Logout} onAction={handleSignOut} />
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading}
      selectedItemId={selectedId}
      onSelectionChange={(id) => setSelectedId(id ?? undefined)}
      searchBarPlaceholder={
        stones
          ? `Search today (${stones.doingCount}/2 doing stones · ${formatDurationMinutes(stones.focusMinutesToday)} focus)`
          : "Search today's tasks and captured tasks..."
      }
    >
      {running ? (
        <List.Section title="Deep Work Running">
          <List.Item
            id={`running:${running.sessionId}`}
            title={running.title}
            subtitle={
              running.pausedAt
                ? "Paused"
                : runningTimer?.isBellReached
                  ? "Bell reached — open Little Monk"
                  : `${running.plannedMinutes} min session`
            }
            icon={{ source: Icon.Dot, tintColor: running.pausedAt ? Color.SecondaryText : Color.Orange }}
            accessories={[
              {
                text: running.pausedAt
                  ? "Paused"
                  : runningTimer
                    ? `Bell ${formatShortTime(new Date(runningTimer.endsAtMs).toISOString())}`
                    : "",
              },
            ]}
            actions={
              <ActionPanel>
                <OpenLittleMonkAction
                  title="Open Running Session"
                  destination={{ kind: "session", id: running.sessionId, taskId: running.taskId }}
                  useNativeApp={useNativeApp}
                  icon={Icon.Clock}
                />
                {useNativeApp ? (
                  <OpenLittleMonkAction
                    title="Park a Thought"
                    destination={{ kind: "park" }}
                    useNativeApp={true}
                    icon={Icon.PlusCircle}
                  />
                ) : null}
                {commonActions}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      <List.Section title="Today" subtitle={String(todayItems.length)}>
        {todayItems.map((item) => {
          const isRunningTask = running?.taskId === item.taskId;
          const timeText = formatShortTime(item.start);
          const subtitle = item.kind === "session" ? `${timeText} · ${formatDurationMinutes(item.minutes)}` : timeText;
          const destination =
            item.kind === "session"
              ? ({ kind: "session", id: item.id, taskId: item.taskId } as const)
              : ({ kind: "task", id: item.taskId } as const);

          return (
            <List.Item
              key={`${item.kind}:${item.id}`}
              id={`${item.kind}:${item.id}`}
              title={item.title}
              subtitle={subtitle}
              icon={
                item.taskDone
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : item.state === "running"
                    ? { source: Icon.Dot, tintColor: Color.Orange }
                    : item.urgent
                      ? { source: Icon.Bell, tintColor: Color.Red }
                      : item.kind === "session"
                        ? { source: Icon.Clock, tintColor: Color.Orange }
                        : { source: Icon.Circle, tintColor: Color.SecondaryText }
              }
              accessories={[
                ...(item.urgent ? [{ tag: { value: "Urgent", color: Color.Red } }] : []),
                {
                  text: item.taskDone
                    ? "Done"
                    : item.kind === "session" && (item.state === "ended" || item.state === "reviewed")
                      ? "Session ended"
                      : item.kind === "session"
                        ? "Deep work"
                        : "Task",
                },
              ]}
              actions={
                <ActionPanel>
                  <OpenLittleMonkAction
                    title="Open in Little Monk"
                    destination={destination}
                    useNativeApp={useNativeApp}
                  />
                  {!isRunningTask ? (
                    <Action
                      title={item.taskDone ? "Reopen Task" : "Mark Task Done"}
                      icon={item.taskDone ? Icon.Circle : Icon.CheckCircle}
                      onAction={() => toggleDone(item.taskId, item.title, !item.taskDone)}
                    />
                  ) : null}
                  <Action.CopyToClipboard title="Copy Title" content={item.title} />
                  {commonActions}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      <List.Section title="Captured Tasks" subtitle={String(capturedTasks.length)}>
        {capturedTasks.map((task) => {
          const isRunningTask = running?.taskId === task.id;
          return (
            <List.Item
              key={`captured:${task.id}`}
              id={`captured:${task.id}`}
              title={task.title}
              icon={{ source: Icon.Circle, tintColor: Color.SecondaryText }}
              accessories={[{ text: task.deepWork ? "Deep work" : "Captured" }]}
              actions={
                <ActionPanel>
                  <OpenLittleMonkAction
                    title="Open in Little Monk"
                    destination={{ kind: "task", id: task.id }}
                    useNativeApp={useNativeApp}
                  />
                  {!isRunningTask ? (
                    <Action
                      title="Mark Task Done"
                      icon={Icon.CheckCircle}
                      onAction={() => toggleDone(task.id, task.title, true)}
                    />
                  ) : null}
                  <Action.CopyToClipboard title="Copy Title" content={task.title} />
                  {commonActions}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      {stones ? (
        <List.Section title="Daily Stones">
          <List.Item
            id="stones:doing"
            title="Doing Stones"
            subtitle="Two stones for doing; close your day in Little Monk for the third"
            icon={{ source: Icon.CircleProgress, tintColor: Color.Orange }}
            accessories={[
              { tag: { value: `${stones.doingCount}/2`, color: Color.Orange } },
              { text: `${formatDurationMinutes(stones.focusMinutesToday)} focus` },
            ]}
            actions={
              <ActionPanel>
                <OpenLittleMonkAction
                  title={offersClose ? "Close Your Day" : "Open Today"}
                  destination={offersClose ? { kind: "close-day" } : { kind: "today" }}
                  useNativeApp={useNativeApp}
                  icon={Icon.Sun}
                />
                <OpenLittleMonkAction
                  title="Open Insights"
                  destination={{ kind: "insights" }}
                  useNativeApp={useNativeApp}
                  icon={Icon.BarChart}
                />
                {commonActions}
              </ActionPanel>
            }
          />
          <List.Item
            id="stones:summary"
            title="Today's Progress"
            subtitle={`${stones.completedTaskCount} tasks done · ${stones.endedSessionCount} sessions ended`}
            icon={{ source: Icon.BarChart, tintColor: Color.SecondaryText }}
            accessories={[{ text: formatDurationMinutes(stones.focusMinutesToday) }]}
            actions={
              <ActionPanel>
                <OpenLittleMonkAction
                  title="Open Insights"
                  destination={{ kind: "insights" }}
                  useNativeApp={useNativeApp}
                  icon={Icon.BarChart}
                />
                <OpenLittleMonkAction title="Open Today" destination={{ kind: "today" }} useNativeApp={useNativeApp} />
                {commonActions}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {todayItems.length === 0 && capturedTasks.length === 0 && !running && !stones ? (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="Nothing Planned Today"
          description="Add a task or capture a thought to start your day."
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      ) : null}
    </List>
  );
}
