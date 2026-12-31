import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
} from "@raycast/api";
import { ReactNode } from "react";
import { DayTasks, subtasksWithPlannedTime } from "../lib/sunsama-client";
import { addDays, todayString, toDayString } from "../lib/date";
import { openIntegration, serviceName } from "../lib/open-integration";
import { PRIORITIES, PRIORITY_KEYS } from "../lib/priority";
import { xShortcut } from "../lib/shortcuts";
import { TaskActions } from "../lib/task-actions";
import { formatDuration, formatElapsed, liveTrackedSeconds } from "../lib/time";
import { taskUrl } from "../lib/urls";
import { nextWeekStart, parseWeekStart } from "../lib/week";
import { Objective, Task } from "../lib/types";
import { SignOutAction } from "./sign-out-action";
import { AddSubtasksForm } from "./add-subtasks-form";
import { EditTaskForm } from "./edit-task-form";
import { SetTimeForm } from "./set-time-form";
import { SubtasksList } from "./subtasks-list";
import { TaskDetail } from "./task-detail";
import { TrackTimeForm } from "./track-time-form";

/** Action label for a task's integration link, e.g. "Open in Trello". */
function integrationLabel(service?: string): string {
  const name = serviceName(service);
  return name ? `Open in ${name}` : "Open Link";
}

function accessories(task: Task, now: number): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  if (task.priority) {
    items.push({
      icon: {
        source: Icon.Exclamationmark,
        tintColor: PRIORITIES[task.priority].color,
      },
      tooltip: `Priority: ${PRIORITIES[task.priority].title}`,
    });
  }
  if (task.parallel) {
    items.push({ icon: Icon.Shuffle, tooltip: "Parallel" });
  }
  if (task.channelName) {
    items.push({
      tag: { value: task.channelName, color: Color.SecondaryText },
      tooltip: "Channel",
    });
  }
  if (task.startTime) {
    items.push({
      icon: Icon.Calendar,
      text: task.startTime,
      tooltip: "Scheduled start",
    });
  }
  if (task.isRunning) {
    // Tracked total plus the live session, when the server reports its start.
    // Without a start we can only show the total — still green, to signal that
    // the timer is running.
    items.push({
      tag: {
        value: formatElapsed(liveTrackedSeconds(task, now)),
        color: Color.Green,
      },
      icon: { source: Icon.Stopwatch, tintColor: Color.Green },
      tooltip: "Timer running",
    });
  } else if (task.trackedSeconds > 0) {
    items.push({
      tag: {
        value: formatElapsed(task.trackedSeconds),
        color: Color.SecondaryText,
      },
      icon: { source: Icon.Stopwatch, tintColor: Color.SecondaryText },
    });
  }
  if (task.subtasks.length) {
    const done = task.subtasks.filter((s) => s.completed).length;
    items.push({
      icon: Icon.CheckCircle,
      text: `${done}/${task.subtasks.length}`,
    });
  }
  if (typeof task.timeEstimate === "number" && task.timeEstimate > 0) {
    items.push({ icon: Icon.Clock, text: formatDuration(task.timeEstimate) });
  }
  return items;
}

interface Props {
  task: Task;
  /** The day the row sits under, with its complete order. */
  day: DayTasks;
  /** The day's tasks as displayed, which moving up and down steps through. */
  visible: Task[];
  /** Hides moving up and down: a search can hide the tasks they step past. */
  isSearching: boolean;
  /** The week's objectives, offered for linking. */
  objectives: Objective[];
  actions: TaskActions;
  revalidate: () => void;
  now: number;
  showDetails: boolean;
  workspace: string | null;
  useDeepLinks: boolean;
  /** Actions for the list as a whole, shown last. */
  listActions?: ReactNode;
}

/** One task row with its details pane and full action panel. */
export function TaskListItem({
  task,
  day,
  visible,
  isSearching,
  objectives,
  actions,
  revalidate,
  now,
  showDetails,
  workspace,
  useDeepLinks,
  listActions,
}: Props) {
  const objective = objectives.find((o) => o.id === task.objectiveId);
  return (
    <List.Item
      icon={
        task.isRunning
          ? { source: Icon.Stopwatch, tintColor: Color.Green }
          : task.completed
            ? { source: Icon.CheckCircle, tintColor: Color.Green }
            : { source: Icon.Circle, tintColor: Color.SecondaryText }
      }
      title={task.title}
      // The pane carries everything the accessories do, and the row is too
      // narrow for both once it's open.
      accessories={showDetails ? undefined : accessories(task, now)}
      detail={
        showDetails && (
          <TaskDetail
            task={task}
            objective={objective?.title}
            // Only a ticking row gets the clock, so the others stay memoized.
            now={task.timerStart ? now : 0}
            sunsamaUrl={taskUrl(task.id, workspace, useDeepLinks)}
          />
        )
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {task.isRunning ? (
              <Action
                title="Stop Timer"
                icon={Icon.Stop}
                onAction={() => actions.onStopTimer(task)}
              />
            ) : (
              <Action
                title="Start Timer"
                icon={Icon.Stopwatch}
                onAction={() => actions.onStartTimer(task)}
              />
            )}
            {/* Second in the panel, so Raycast gives it ⌘↩ itself. Setting
                that shortcut explicitly is rejected as reserved (dev.log:
                "reserved by Raycast and has been removed"). */}
            {task.completed ? (
              <Action
                title="Mark as Incomplete"
                icon={Icon.Circle}
                onAction={() => actions.onReopen(task)}
              />
            ) : (
              <Action
                title="Mark as Completed"
                icon={Icon.Check}
                onAction={() => actions.onComplete(task)}
              />
            )}
            {task.subtasks.length > 0 && (
              <Action.Push
                title="View Subtasks"
                icon={Icon.List}
                shortcut={xShortcut("u", "shift")}
                target={<SubtasksList task={task} onChanged={revalidate} />}
              />
            )}
            <Action.Push
              title="Add Subtasks"
              icon={Icon.PlusCircle}
              shortcut={Keyboard.Shortcut.Common.New}
              target={<AddSubtasksForm task={task} onSaved={revalidate} />}
            />
            <Action.Push
              title="Edit Task"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={
                <EditTaskForm task={task} day={day.day} onSaved={revalidate} />
              }
            />
            {/* Deep link when that setting is on; otherwise the web link,
                shown only when the workspace is known — it can't be built
                without it, and Sunsama's home page isn't worth an action. */}
            {(useDeepLinks || workspace) && (
              // Action.Open, not OpenInBrowser: `sunsama://` must go to the
              // desktop app's scheme handler, not a browser.
              <Action.Open
                title="Open in Sunsama"
                icon={Icon.CloudSun}
                target={taskUrl(task.id, workspace, useDeepLinks)!}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
            )}
            {task.integrationUrl && (
              <Action
                title={integrationLabel(task.integrationService)}
                icon={Icon.Link}
                // The task's own page takes Open; the linked item in another
                // service is the "open with" of the pair.
                shortcut={Keyboard.Shortcut.Common.OpenWith}
                onAction={() =>
                  openIntegration(
                    task.integrationUrl as string,
                    task.integrationService,
                  )
                }
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ActionPanel.Submenu
              title="Snooze"
              icon={Icon.Moon}
              shortcut={xShortcut("s", "shift")}
            >
              <Action
                title="Tomorrow"
                icon={Icon.Sun}
                onAction={() =>
                  actions.onSnooze(task, addDays(todayString(), 1), "tomorrow")
                }
              />
              <Action
                title="Next Week"
                icon={Icon.Calendar}
                onAction={() => {
                  const { weekStartsOn } = getPreferenceValues<Preferences>();
                  const target = nextWeekStart(
                    todayString(),
                    parseWeekStart(weekStartsOn),
                  );
                  actions.onSnooze(task, target, "next week");
                }}
              />
              <Action.PickDate
                title="Pick a Day…"
                icon={Icon.Calendar}
                type={Action.PickDate.Type.Date}
                min={new Date()}
                onChange={(date) => {
                  if (!date) return;
                  const target = toDayString(date);
                  actions.onSnooze(task, target, target);
                }}
              />
            </ActionPanel.Submenu>
            {!isSearching && (
              <>
                <Action
                  title="Move up"
                  icon={Icon.ArrowUp}
                  shortcut={Keyboard.Shortcut.Common.MoveUp}
                  onAction={() => actions.onMove(task, -1, day, visible)}
                />
                <Action
                  title="Move Down"
                  icon={Icon.ArrowDown}
                  shortcut={Keyboard.Shortcut.Common.MoveDown}
                  onAction={() => actions.onMove(task, 1, day, visible)}
                />
              </>
            )}
            <Action
              title="Move to Top"
              icon={Icon.ArrowUpCircle}
              shortcut={xShortcut("arrowUp", "opt", "shift")}
              onAction={() => actions.onMoveTo(task, "top", day)}
            />
            <Action
              title="Move to Bottom"
              icon={Icon.ArrowDownCircle}
              shortcut={xShortcut("arrowDown", "opt", "shift")}
              onAction={() => actions.onMoveTo(task, "bottom", day)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.Push
              title="Set Planned Time"
              icon={Icon.Clock}
              shortcut={xShortcut("p", "shift")}
              target={
                <SetTimeForm
                  taskId={task.id}
                  title={task.title}
                  currentMinutes={task.timeEstimate ?? 0}
                  clearSubtaskIds={subtasksWithPlannedTime(task)}
                  onSaved={revalidate}
                />
              }
            />
            <Action.Push
              title="Add Tracked Time"
              icon={Icon.Stopwatch}
              shortcut={xShortcut("t", "shift")}
              target={<TrackTimeForm task={task} onSaved={revalidate} />}
            />
            <Action
              title={task.parallel ? "Set to Focused" : "Set to Parallel"}
              icon={task.parallel ? Icon.Headphones : Icon.Shuffle}
              shortcut={xShortcut("f", "shift")}
              onAction={() => actions.onSetParallel(task, !task.parallel)}
            />
            <ActionPanel.Submenu
              title="Set Priority"
              icon={Icon.Exclamationmark}
              shortcut={xShortcut("i", "shift")}
            >
              {PRIORITY_KEYS.map((key) => (
                <Action
                  key={key}
                  title={PRIORITIES[key].title}
                  icon={{
                    source: Icon.Exclamationmark,
                    tintColor: PRIORITIES[key].color,
                  }}
                  onAction={() => actions.onSetPriority(task, key)}
                />
              ))}
              {task.priority && (
                <Action
                  title="Clear"
                  icon={Icon.XMarkCircle}
                  onAction={() => actions.onSetPriority(task, null)}
                />
              )}
            </ActionPanel.Submenu>
            {(objectives.length > 0 || task.objectiveId) && (
              <ActionPanel.Submenu
                title="Link to Objective"
                icon={Icon.BullsEye}
                shortcut={xShortcut("g", "shift")}
              >
                {objectives.map((o) => (
                  <Action
                    key={o.id}
                    title={o.title}
                    icon={
                      o.id === task.objectiveId ? Icon.Check : Icon.BullsEye
                    }
                    onAction={() => actions.onAlign(task, o)}
                  />
                ))}
                {task.objectiveId && (
                  <Action
                    title="Unlink"
                    icon={Icon.XMarkCircle}
                    onAction={() => actions.onAlign(task, null)}
                  />
                )}
              </ActionPanel.Submenu>
            )}
            <Action
              title="Delete Task"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => actions.onDelete(task)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {listActions}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            <SignOutAction onSignOut={actions.onSignOut} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
