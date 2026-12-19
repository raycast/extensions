import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";

import { historyNotice } from "./api/parse";
import { fetchProfile, fetchTasks, setTaskCompleted } from "./api/promethee";
import type { Task, TaskFilter, TaskList } from "./api/types";
import { TaskDetail } from "./components/task-detail";
import { TaskForm } from "./components/task-form";
import { DisconnectAction, ErrorList, showError } from "./components/feedback";
import { formatIsoDate, formatTimestamp, todayIso } from "./lib/dates";
import { priorityLabel } from "./lib/format";
import { openPromethee } from "./lib/open-promethee";
import { taskPreferences } from "./lib/preferences";
import { TASK_FILTERS, emptyTaskTitle, groupTasksByProject, taskQuery } from "./lib/tasks";
import { useAsyncData } from "./lib/use-async";

export default function Command() {
  const prefs = taskPreferences();
  const [filter, setFilter] = useState<TaskFilter>(prefs.filter);
  const [nonce, setNonce] = useState(0);
  const state = useAsyncData(`${filter}:${prefs.showCompleted}:${nonce}`, () => loadTasks(filter, prefs.showCompleted));

  if (state.error) return <ErrorList error={state.error} onRetry={() => setNonce((value) => value + 1)} />;

  const tasks = state.data?.tasks ?? [];
  const notice = state.data ? historyNotice(state.data.history, formatTimestamp) : undefined;
  const groups = groupTasksByProject(tasks);

  return (
    <List
      isLoading={state.isLoading}
      searchBarPlaceholder="Search tasks"
      navigationTitle="My Tasks"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Tasks" value={filter} onChange={(value) => setFilter(value as TaskFilter)}>
          {TASK_FILTERS.map((item) => (
            <List.Dropdown.Item key={item.value} title={item.title} value={item.value} />
          ))}
        </List.Dropdown>
      }
    >
      {notice ? (
        <List.Section title="Plan">
          <List.Item title={notice} icon={Icon.Info} />
        </List.Section>
      ) : null}
      {groups.length === 0 && !state.isLoading ? (
        <List.EmptyView
          title={emptyTaskTitle(filter)}
          description="Create a task, or change the filter."
          actions={
            <ActionPanel>
              <Action.Push
                title="Create Task"
                icon={Icon.Plus}
                target={<TaskForm embedded onDone={() => setNonce((value) => value + 1)} />}
              />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setNonce((value) => value + 1)} />
            </ActionPanel>
          }
        />
      ) : (
        groups.map((group) => (
          <List.Section key={group.title} title={group.title} subtitle={`${group.tasks.length}`}>
            {group.tasks.map((task) => (
              <TaskItem key={task.id || task.text} task={task} onChange={() => setNonce((value) => value + 1)} />
            ))}
          </List.Section>
        ))
      )}
    </List>
  );
}

function TaskItem({ task, onChange }: { task: Task; onChange: () => void }) {
  const label = priorityLabel(task.priority);
  return (
    <List.Item
      title={task.text || "Untitled task"}
      icon={task.completed ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
      keywords={[task.projectName ?? "", label ?? ""]}
      accessories={[
        ...(label ? [{ tag: { value: label, color: priorityColor(task.priority) } }] : []),
        ...(task.dueDate ? [{ text: `Due ${formatIsoDate(task.dueDate)}` }] : []),
        ...(!task.dueDate && task.scheduledDate ? [{ text: formatIsoDate(task.scheduledDate) }] : []),
      ]}
      actions={<TaskActions task={task} onChange={onChange} />}
    />
  );
}

function TaskActions({ task, onChange }: { task: Task; onChange: () => void }) {
  return (
    <ActionPanel>
      <Action
        title={task.completed ? "Reopen Task" : "Complete Task"}
        icon={task.completed ? Icon.Circle : Icon.CheckCircle}
        onAction={() => toggleTask(task, onChange)}
      />
      <Action.Push title="Create Task" icon={Icon.Plus} target={<TaskForm embedded onDone={onChange} />} />
      <Action.Push title="Edit Task" icon={Icon.Pencil} target={<TaskForm embedded task={task} onDone={onChange} />} />
      <Action.Push title="Show Task Details" icon={Icon.Info} target={<TaskDetail task={task} />} />
      <Action.CopyToClipboard title="Copy Task Title" content={task.text} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onChange}
      />
      <Action title="Open Promethee" icon={Icon.AppWindow} onAction={() => openPromethee(task.text)} />
      <DisconnectAction onDone={onChange} />
    </ActionPanel>
  );
}

async function toggleTask(task: Task, onChange: () => void) {
  try {
    await setTaskCompleted(task.id, !task.completed);
    await showToast({ style: Toast.Style.Success, title: task.completed ? "Task reopened" : "Task completed" });
    onChange();
  } catch (error) {
    await showError(error);
  }
}

async function loadTasks(filter: TaskFilter, showCompleted: boolean): Promise<TaskList> {
  const profile = await fetchProfile();
  return fetchTasks(taskQuery(filter, { showCompleted, today: todayIso(profile.timezone) }));
}

function priorityColor(priority?: number) {
  if (priority === 3) return Color.Red;
  if (priority === 2) return Color.Orange;
  return Color.SecondaryText;
}
