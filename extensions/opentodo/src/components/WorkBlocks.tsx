import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { formatErrorMessage } from "../api/errors";
import { getOpenTodoClient } from "../api/instance";
import type { Task, Workspace } from "../api/types";
import { useFocusTimer } from "../hooks/useFocusTimer";
import type { OptimisticMutator } from "../hooks/useOpenTodoData";
import {
  formatDueLabel,
  formatDurationMinutes,
  getLocalToday,
} from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { blockEnd } from "../lib/focus";
import { getTaskWebUrl } from "../lib/urls";
import { checkPlan, focusAllowed, plannedBlocks } from "../lib/work-blocks";
import { isWorkspaceFeatureEnabled } from "../lib/workspaces";
import { EditBlockActions, supportsBlocks } from "./WorkBlockForm";
import { OpenTodoErrorView } from "./OpenTodoErrorView";
import { WorkspaceFeatureDisabledView } from "./WorkspaceFeatureDisabledView";
import { WorkspaceSwitcherAction } from "./WorkspaceSwitcherAction";

type Timer = ReturnType<typeof useFocusTimer>;
type AgendaProps = {
  scope: string;
  workspace: Workspace;
  workspaces: Workspace[];
  tasks: Task[];
  onSwitch: (id: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  optimisticMutate: OptimisticMutator;
};

function refreshAction(onRefresh: () => Promise<void>) {
  return (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={onRefresh}
    />
  );
}

export function FocusRow({
  timer,
  task,
  onRefresh,
  switcher,
}: {
  timer: Timer;
  task?: Task;
  onRefresh: () => Promise<void>;
  switcher: React.ReactNode;
}) {
  const { block, entry, offset } = timer;
  if (timer.error)
    return (
      <List.Item
        title="Could not load Focus timer"
        subtitle={safeText(formatErrorMessage(timer.error))}
        icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
        actions={
          <ActionPanel>
            <Action
              title="Retry Focus Timer"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
            {switcher}
          </ActionPanel>
        }
      />
    );
  if (!block || !task) return null;
  const paused = block.entryId === null;
  const end = entry && blockEnd(block, entry);
  const remaining = end ? Math.ceil((end - Date.now() - offset) / 60000) : null;
  const expired = remaining !== null && remaining <= 0;
  async function change(action: () => Promise<void> | undefined) {
    try {
      await action();
      void onRefresh();
    } catch (err) {
      await showFailureToast(err, { title: "Could not change focus" });
      void timer.revalidate();
    }
  }
  return (
    <List.Item
      icon={{
        source: paused ? Icon.Pause : Icon.Stopwatch,
        tintColor: Color.Green,
      }}
      title={safeText(task.title, "Untitled Task")}
      subtitle={
        paused
          ? "Focus paused"
          : expired
            ? "Time’s up · Finish to stop tracking"
            : remaining
              ? `${remaining} min left`
              : "Focusing"
      }
      actions={
        <ActionPanel>
          {paused && (
            <Action
              title="Resume Focus"
              icon={Icon.Play}
              onAction={() => change(timer.resume)}
            />
          )}
          <Action
            title="Finish Focus"
            icon={Icon.CheckCircle}
            onAction={() => change(() => timer.finish())}
          />
          {!paused && !expired && (
            <Action
              title="Pause Focus"
              icon={Icon.Pause}
              onAction={() => change(() => timer.finish(true))}
            />
          )}
          {block.durationMs && (
            <Action
              title="Extend by 5 Minutes"
              icon={Icon.Plus}
              onAction={() => change(timer.extend)}
            />
          )}
          {switcher}
          {refreshAction(onRefresh)}
        </ActionPanel>
      }
    />
  );
}

export function WorkBlockSections(
  props: AgendaProps & { timer: Timer; todayOnly?: boolean },
) {
  const {
    scope,
    workspace,
    workspaces,
    onRefresh,
    tasks,
    optimisticMutate,
    onSwitch,
    timer,
    todayOnly = false,
  } = props;
  const today = getLocalToday();
  const client = getOpenTodoClient(scope);
  const blocks = plannedBlocks(tasks, today, todayOnly);
  const days = new Map<string, typeof blocks>();
  for (const item of blocks) {
    const rows = days.get(item.block.date);
    if (rows) rows.push(item);
    else days.set(item.block.date, [item]);
  }
  const switcher = (
    <WorkspaceSwitcherAction
      workspaces={workspaces}
      selectedId={workspace.id}
      onSelect={onSwitch}
    />
  );
  const canFocus = focusAllowed(workspace) && !client.isWorkspaceScopedToken;
  const canStart =
    canFocus && timer.ready && !timer.error && !timer.entry && !timer.block;
  const active =
    !todayOnly && canFocus && timer.block
      ? tasks.find((t) => t.id === timer.block?.taskId)
      : undefined;
  const refresh = refreshAction(onRefresh);
  // Time Tracking renders its own timer row above today's blocks.
  const showFocus = !todayOnly && canFocus && Boolean(active || timer.error);
  if (!blocks.length && !showFocus && !todayOnly)
    return (
      <List.EmptyView
        icon={Icon.Calendar}
        title="No upcoming work blocks"
        description="In My Tasks, select an open task and choose Plan a Work Block."
        actions={
          <ActionPanel>
            {switcher}
            {refresh}
          </ActionPanel>
        }
      />
    );
  return (
    <>
      {showFocus && (
        <List.Section title="Focus">
          <FocusRow
            timer={timer}
            task={active}
            onRefresh={onRefresh}
            switcher={switcher}
          />
        </List.Section>
      )}
      {Array.from(days, ([date, items]) => (
        <List.Section
          key={date}
          title={
            date === today ? "Today’s Work Blocks" : formatDueLabel({ date })
          }
          subtitle={`${formatDurationMinutes(items.reduce((sum, i) => sum + i.block.minutes, 0))} planned`}
        >
          {items.map(({ task, block }, i) => {
            async function start() {
              try {
                await checkPlan(
                  getOpenTodoClient(scope),
                  task,
                  workspace.id,
                  block,
                );
                await timer.start(task.id, block.minutes * 60000);
                void onRefresh();
                await showToast({
                  style: Toast.Style.Success,
                  title: `Focus started · ${formatDurationMinutes(block.minutes)}`,
                  message: "Choose Finish Focus when the countdown ends.",
                });
              } catch (err) {
                await showFailureToast(err, { title: "Could not start focus" });
                void timer.revalidate();
                void onRefresh();
              }
            }
            return (
              <List.Item
                key={`${task.id}-${date}-${i}`}
                title={safeText(task.title, "Untitled Task")}
                icon={{ source: Icon.Calendar, tintColor: Color.Blue }}
                accessories={[
                  { text: block.time, icon: Icon.Clock },
                  {
                    tag: {
                      value: formatDurationMinutes(block.minutes),
                      color: Color.Blue,
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    {canStart && date === today && (
                      <Action
                        title="Start Focus"
                        icon={Icon.Play}
                        onAction={start}
                      />
                    )}
                    <EditBlockActions
                      task={task}
                      allTasks={tasks}
                      block={block}
                      workspace={workspace}
                      scope={scope}
                      onRefresh={onRefresh}
                      optimisticMutate={optimisticMutate}
                    />
                    <Action.OpenInBrowser
                      title="Open Task in OpenTodo"
                      url={getTaskWebUrl(client.baseUrl, task.id)}
                    />
                    {switcher}
                    {refresh}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </>
  );
}

export function WorkBlockAgenda(props: AgendaProps) {
  const { workspace, scope } = props;
  const { error, revalidate, data } = usePromise(supportsBlocks, [scope], {
    onError: () => {},
  });
  const canFocus =
    focusAllowed(workspace) && !getOpenTodoClient(scope).isWorkspaceScopedToken;
  const timer = useFocusTimer(canFocus);
  async function refresh() {
    await Promise.all([props.onRefresh(), canFocus && timer.revalidate()]);
  }
  if (!isWorkspaceFeatureEnabled(workspace, "calendar"))
    return (
      <WorkspaceFeatureDisabledView
        workspace={workspace}
        workspaces={props.workspaces}
        feature="calendar"
        onSelectWorkspace={props.onSwitch}
        onFeatureEnabled={props.onRefresh}
      />
    );
  if (error) return <OpenTodoErrorView error={error} onRetry={revalidate} />;
  if (data !== scope) return null;
  return <WorkBlockSections {...props} timer={timer} onRefresh={refresh} />;
}
