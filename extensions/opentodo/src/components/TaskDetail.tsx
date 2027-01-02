import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { startTimerForTask } from "../actions/start-timer";
import {
  celebrateIfEnabled,
  getExtensionPreferences,
  getOpenTodoClient,
} from "../api/instance";
import { scopePrefix } from "../lib/cache";
import type {
  Comment,
  CommentReaction,
  CustomFieldDef,
  Label,
  Project,
  Reminder,
  Section,
  Task,
  TaskPriority,
  TimeEntry,
  Workspace,
} from "../api/types";
import {
  formatDeadlineCountdown,
  formatDueLabel,
  formatDurationMinutes,
  formatRelativeTimestamp,
  formatSectorLabel,
} from "../lib/dates";
import { isEncryptedValue, requireWritableText, safeText } from "../lib/e2ee";
import {
  commandShortcut,
  shortcutLabels,
  ENERGY_META,
  PRIORITY_META,
  getTaskCheckboxIcon,
  resolveColor,
} from "../lib/ui";
import { computeUrgencyScore, isTaskBlocked } from "../lib/urgency";
import { getFocusWebUrl, getTaskWebUrl } from "../lib/urls";
import {
  WorkspacePartitioner,
  isWorkspaceFeatureEnabled,
} from "../lib/workspaces";
import { LinkPersonAction } from "./PeopleList";
import { PlanWorkBlock } from "./WorkBlockForm";
import { setTaskCompletion, workBlocks } from "../lib/work-blocks";
import { TaskForm } from "./TaskForm";

interface TaskDetailProps {
  task: Task;
  allTasks: Task[];
  workspaces: Workspace[];
  projects: Project[];
  sections: Section[];
  labels: Label[];
  fields: CustomFieldDef[];
  runningEntry: TimeEntry | null;
  partitioner: WorkspacePartitioner;
  onRefresh: () => Promise<void>;
}

function AppendTaskNoteForm({
  taskId,
  onAppended,
}: {
  taskId: string;
  onAppended: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [text, setText] = useState("");

  async function handleSubmit() {
    if (!text.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter note text to append",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      requireWritableText(await client.getMe());
      await client.appendTaskNote(taskId, text.trim());
      await showToast({
        style: Toast.Style.Success,
        title: "Appended to task note",
      });
      await onAppended();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to append note" });
    }
  }

  return (
    <Form
      navigationTitle="Append to Task Note"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Append Note"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Text to Append"
        placeholder="Markdown text to safely append without overwriting…"
        value={text}
        onChange={setText}
        autoFocus
      />
    </Form>
  );
}

function AddCommentForm({
  taskId,
  onAdded,
}: {
  taskId: string;
  onAdded: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [body, setBody] = useState("");

  async function handleSubmit() {
    if (!body.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Comment cannot be empty",
      });
      return;
    }
    try {
      const client = getOpenTodoClient();
      requireWritableText(await client.getMe());
      await client.createComment(taskId, body.trim());
      await showToast({ style: Toast.Style.Success, title: "Comment added" });
      await onAdded();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to add comment" });
    }
  }

  return (
    <Form
      navigationTitle="Add Comment"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Post Comment"
            icon={Icon.SpeechBubble}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="body"
        title="Comment"
        placeholder="Write a comment…"
        value={body}
        onChange={setBody}
        autoFocus
      />
    </Form>
  );
}

function TaskCommentsView({ task }: { task: Task }) {
  const {
    data: comments = [],
    isLoading,
    revalidate,
  } = useCachedPromise(
    async (id: string, scope: string) =>
      getOpenTodoClient(scope).listComments(id),
    [task.id, scopePrefix()],
  );

  async function toggleReaction(comment: Comment, reaction: CommentReaction) {
    try {
      const existing = Object.keys(
        comment.reactions ?? {},
      ) as CommentReaction[];
      const next = existing.includes(reaction)
        ? existing.filter((r) => r !== reaction)
        : [...existing, reaction];
      await getOpenTodoClient().setCommentReactions(comment.id, next);
      await revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to update reaction" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Comments · ${safeText(task.title, "Untitled Task")}`}
      searchBarPlaceholder="Search comments…"
      isShowingDetail
    >
      {comments.length === 0 ? (
        <List.EmptyView
          icon={Icon.SpeechBubble}
          title="No comments yet"
          description={`Press ${shortcutLabels.create} to add a comment to this task.`}
          actions={
            <ActionPanel>
              <Action.Push
                title="Add Comment"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={
                  <AddCommentForm
                    taskId={task.id}
                    onAdded={async () => {
                      await revalidate();
                    }}
                  />
                }
              />
            </ActionPanel>
          }
        />
      ) : (
        comments.map((c) => {
          const reactionSummary = Object.entries(c.reactions ?? {})
            .filter(([, users]) => users.length > 0)
            .map(([k, users]) => `${k} (${users.length})`)
            .join(" · ");

          return (
            <List.Item
              key={c.id}
              title={safeText(c.body).slice(0, 80)}
              subtitle={c.author_name || c.author_email || undefined}
              accessories={[{ text: formatRelativeTimestamp(c.created_at) }]}
              detail={
                <List.Item.Detail
                  markdown={`${safeText(c.body)}${reactionSummary ? `\n\n---\n**Reactions:** ${reactionSummary}` : ""}`}
                />
              }
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Add Comment"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    target={
                      <AddCommentForm
                        taskId={task.id}
                        onAdded={async () => {
                          await revalidate();
                        }}
                      />
                    }
                  />
                  <ActionPanel.Submenu title="React" icon={Icon.Heart}>
                    {(
                      [
                        "thumbs_up",
                        "heart",
                        "check",
                        "eyes",
                        "party",
                        "question",
                      ] as CommentReaction[]
                    ).map((r) => (
                      <Action
                        key={r}
                        title={r.replace("_", " ")}
                        onAction={() => toggleReaction(c, r)}
                      />
                    ))}
                  </ActionPanel.Submenu>
                  <Action
                    title="Delete Comment"
                    style={Action.Style.Destructive}
                    icon={Icon.Trash}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      if (
                        !(await confirmAlert({
                          title: "Delete Comment?",
                          message:
                            "This permanently deletes the comment and cannot be undone.",
                          primaryAction: {
                            title: "Delete",
                            style: Alert.ActionStyle.Destructive,
                          },
                        }))
                      ) {
                        return;
                      }
                      try {
                        await getOpenTodoClient().deleteComment(c.id);
                        await revalidate();
                      } catch (err) {
                        await showFailureToast(err, {
                          title: "Failed to delete comment",
                        });
                      }
                    }}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}

function AddReminderForm({
  task,
  onAdded,
}: {
  task: Task;
  onAdded: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [kind, setKind] = useState<string>(task.due ? "relative" : "absolute");
  const [offset, setOffset] = useState<string>("0");
  const [fireDate, setFireDate] = useState<Date | null>(
    new Date(Date.now() + 3_600_000),
  );
  const [urgent, setUrgent] = useState(false);

  async function handleSubmit() {
    try {
      if (kind === "absolute") {
        if (!fireDate) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Pick a date and time",
          });
          return;
        }
        await getOpenTodoClient().createReminder({
          task_id: task.id,
          kind: "absolute",
          fire_at: fireDate.getTime(),
          urgent,
        });
      } else {
        await getOpenTodoClient().createReminder({
          task_id: task.id,
          kind: kind as "relative" | "deadline",
          offset_minutes: Number(offset) || 0,
          urgent,
        });
      }
      await showToast({
        style: Toast.Style.Success,
        title: "Reminder created",
      });
      await onAdded();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to add reminder" });
    }
  }

  return (
    <Form
      navigationTitle="Add Reminder"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Reminder"
            icon={Icon.Bell}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="kind"
        title="Reminder Type"
        value={kind}
        onChange={setKind}
      >
        <Form.Dropdown.Item
          value="relative"
          title="Relative to Due Date/Time"
        />
        <Form.Dropdown.Item
          value="deadline"
          title="Relative to Deadline (09:00)"
        />
        <Form.Dropdown.Item value="absolute" title="Specific Date & Time" />
      </Form.Dropdown>

      {kind === "absolute" ? (
        <Form.DatePicker
          id="fireAt"
          title="Remind At"
          value={fireDate}
          onChange={setFireDate}
        />
      ) : (
        <Form.Dropdown
          id="offset"
          title="When"
          value={offset}
          onChange={setOffset}
        >
          <Form.Dropdown.Item value="0" title="At time of task" />
          <Form.Dropdown.Item value="-10" title="10 minutes before" />
          <Form.Dropdown.Item value="-30" title="30 minutes before" />
          <Form.Dropdown.Item value="-60" title="1 hour before" />
          <Form.Dropdown.Item value="-1440" title="1 day before" />
        </Form.Dropdown>
      )}
      <Form.Checkbox
        id="urgent"
        label="Urgent reminder"
        value={urgent}
        onChange={setUrgent}
      />
    </Form>
  );
}

function TaskRemindersView({ task }: { task: Task }) {
  const {
    data: allReminders = [],
    isLoading,
    revalidate,
  } = useCachedPromise(
    async (scope: string) => getOpenTodoClient(scope).listReminders(),
    [scopePrefix()],
  );
  const reminders: Reminder[] = allReminders.filter(
    (r) => r.task_id === task.id && !r.deleted_at,
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Reminders · ${safeText(task.title, "Untitled Task")}`}
      searchBarPlaceholder="Search reminders…"
    >
      {reminders.length === 0 ? (
        <List.EmptyView
          icon={Icon.Bell}
          title="No reminders for this task"
          description={`Press ${shortcutLabels.create} to add a personal reminder.`}
          actions={
            <ActionPanel>
              <Action.Push
                title="Add Reminder"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={
                  <AddReminderForm
                    task={task}
                    onAdded={async () => {
                      await revalidate();
                    }}
                  />
                }
              />
            </ActionPanel>
          }
        />
      ) : (
        reminders.map((r) => (
          <List.Item
            key={r.id}
            title={
              r.kind === "absolute" && r.fire_at
                ? formatRelativeTimestamp(r.fire_at)
                : `${r.kind} (${r.offset_minutes ?? 0}m offset)`
            }
            subtitle={r.urgent ? "Urgent" : undefined}
            icon={{
              source: Icon.Bell,
              tintColor: r.urgent ? Color.Red : Color.Blue,
            }}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Add Reminder"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={
                    <AddReminderForm
                      task={task}
                      onAdded={async () => {
                        await revalidate();
                      }}
                    />
                  }
                />
                <Action
                  title="Delete Reminder"
                  style={Action.Style.Destructive}
                  icon={Icon.Trash}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    if (
                      !(await confirmAlert({
                        title: "Delete Reminder?",
                        message:
                          "This permanently deletes the reminder and cannot be undone.",
                        primaryAction: {
                          title: "Delete",
                          style: Alert.ActionStyle.Destructive,
                        },
                      }))
                    ) {
                      return;
                    }
                    try {
                      await getOpenTodoClient().deleteReminder(r.id);
                      await revalidate();
                    } catch (err) {
                      await showFailureToast(err, {
                        title: "Failed to delete reminder",
                      });
                    }
                  }}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

function TaskSubtasksView({
  parentTask,
  allTasks,
  workspaces,
  projects,
  sections,
  labels,
  partitioner,
  onRefresh,
}: {
  parentTask: Task;
  allTasks: Task[];
  workspaces: Workspace[];
  projects: Project[];
  sections: Section[];
  labels: Label[];
  partitioner: WorkspacePartitioner;
  onRefresh: () => Promise<void>;
}) {
  const subtasks = useMemo(
    () =>
      allTasks
        .filter((t) => t.parent_id === parentTask.id && !t.deleted_at)
        .sort(
          (a, b) =>
            Number(Boolean(a.completed_at)) - Number(Boolean(b.completed_at)) ||
            (a.position ?? 0) - (b.position ?? 0),
        ),
    [allTasks, parentTask.id],
  );

  async function toggleSubtask(sub: Task) {
    try {
      await setTaskCompletion(
        getOpenTodoClient(),
        sub,
        sub.completed_at ? null : Date.now(),
      );
      await onRefresh();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to toggle subtask" });
    }
  }

  return (
    <List
      navigationTitle={`Subtasks · ${safeText(parentTask.title, "Untitled Task")}`}
      searchBarPlaceholder="Search subtasks…"
    >
      {subtasks.length === 0 ? (
        <List.EmptyView
          icon={Icon.CheckList}
          title="No subtasks"
          description={`Press ${shortcutLabels.create} to add a subtask.`}
          actions={
            <ActionPanel>
              <Action.Push
                title="Add Subtask"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={
                  <TaskForm
                    mode="create"
                    initialProjectId={parentTask.project_id}
                    initialParentId={parentTask.id}
                    workspaces={workspaces}
                    activeWorkspaceId={partitioner.getTaskWorkspaceId(
                      parentTask,
                    )}
                    projects={projects}
                    sections={sections}
                    labels={labels}
                    partitioner={partitioner}
                    onSaved={onRefresh}
                  />
                }
              />
            </ActionPanel>
          }
        />
      ) : (
        subtasks.map((sub) => (
          <List.Item
            key={sub.id}
            title={safeText(sub.title, "Untitled Task")}
            icon={getTaskCheckboxIcon(sub)}
            accessories={
              sub.due ? [{ text: formatDueLabel(sub.due) }] : undefined
            }
            actions={
              <ActionPanel>
                <Action
                  title={
                    sub.completed_at ? "Reopen Subtask" : "Complete Subtask"
                  }
                  icon={sub.completed_at ? Icon.Circle : Icon.CheckCircle}
                  onAction={() => toggleSubtask(sub)}
                />
                <Action.Push
                  title="Add Subtask"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={
                    <TaskForm
                      mode="create"
                      initialProjectId={parentTask.project_id}
                      initialParentId={parentTask.id}
                      workspaces={workspaces}
                      activeWorkspaceId={partitioner.getTaskWorkspaceId(
                        parentTask,
                      )}
                      projects={projects}
                      sections={sections}
                      labels={labels}
                      partitioner={partitioner}
                      onSaved={onRefresh}
                    />
                  }
                />
                <Action
                  title="Delete Subtask"
                  style={Action.Style.Destructive}
                  icon={Icon.Trash}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    if (
                      !(await confirmAlert({
                        title: `Delete "${safeText(sub.title, "Untitled Task")}"?`,
                        message: "Moves the subtask to Trash.",
                        primaryAction: {
                          title: "Delete",
                          style: Alert.ActionStyle.Destructive,
                        },
                      }))
                    ) {
                      return;
                    }
                    try {
                      await getOpenTodoClient().deleteTask(sub.id);
                      await onRefresh();
                    } catch (err) {
                      await showFailureToast(err, {
                        title: "Failed to delete subtask",
                      });
                    }
                  }}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

export function TaskDetail({
  task: original,
  allTasks: initialTasks,
  workspaces,
  projects,
  sections,
  labels,
  fields,
  runningEntry,
  partitioner: initialPartitioner,
  onRefresh,
}: TaskDetailProps) {
  const { pop } = useNavigation();
  // Raycast keeps the props of a pushed detail even after its list refreshes.
  const [detail, setDetail] = useState({
    task: original,
    allTasks: initialTasks,
    partitioner: initialPartitioner,
  });
  const { task, allTasks, partitioner } = detail;
  function showSavedTask(saved: Task) {
    // PATCH returns the full task, omitting cleared fields. Only carry over
    // the list's workspace state if its placement still matches.
    setDetail({
      ...detail,
      task: { ...saved, task_state: partitioner.getTaskState(saved) },
    });
  }
  const prefs = getExtensionPreferences();
  const client = getOpenTodoClient();

  const {
    data: extra,
    isLoading,
    revalidate: revalidateExtra,
  } = useCachedPromise(
    async (id: string, scope: string) => {
      const client = getOpenTodoClient(scope);
      const [comments, timeEntries, attachments] = await Promise.all([
        client.listComments(id).catch(() => []),
        client.getTaskTimeEntries(id).catch(() => []),
        client.listTaskAttachments(id).catch(() => []),
      ]);
      return { comments, timeEntries, attachments };
    },
    [task.id, scopePrefix()],
  );

  const wsId = partitioner.getTaskWorkspaceId(task);
  const workspace = partitioner.getWorkspaceById(wsId);

  async function afterEdit(saved: Task, selectedId = wsId) {
    void onRefresh();
    if (
      !selectedId ||
      partitioner.getTaskState(saved)?.workspace_id === selectedId
    ) {
      showSavedTask(saved);
      return;
    }
    // A project or workspace move invalidates both the task's state and
    // the set of other tasks we can use for overlap warnings.
    let rows: Task[] = [];
    let current: Task | undefined;
    try {
      rows = await getOpenTodoClient(client.scope).listTasks({
        workspace_id: selectedId,
      });
      current = rows.find((t) => t.id === saved.id);
      if (!current)
        throw new Error("Reopen the task in its current workspace.");
    } catch (error) {
      rows = [];
      await showFailureToast(error, {
        title: "Task saved but workspace unavailable",
      });
    }
    setDetail({
      task: current ?? { ...saved, task_state: undefined },
      allTasks: rows,
      partitioner: new WorkspacePartitioner(workspaces, projects, rows),
    });
  }

  const project = task.project_id
    ? projects.find((p) => p.id === task.project_id)
    : undefined;
  const section = task.section_id
    ? sections.find((s) => s.id === task.section_id)
    : undefined;
  const taskLabels = (task.labels ?? [])
    .map((id) => labels.find((l) => l.id === id))
    .filter((l): l is Label => Boolean(l));
  const subtasks = allTasks.filter(
    (t) => t.parent_id === task.id && !t.deleted_at,
  );
  const doneSubtasks = subtasks.filter((s) => Boolean(s.completed_at)).length;
  const customFields = partitioner.getCustomFieldsForTask(task, fields);
  const urgency = computeUrgencyScore(task, {
    runningTimerTaskId: runningEntry?.taskId ?? null,
  });

  const isRunningThisTask = runningEntry?.taskId === task.id;
  const totalTrackedMin = (extra?.timeEntries ?? []).reduce((sum, e) => {
    if (e.minutes !== undefined) return sum + e.minutes;
    const end = e.endedAt ?? Date.now();
    return sum + Math.max(0, Math.round((end - e.startedAt) / 60_000));
  }, 0);

  const timeTrackingEnabled =
    !!workspace && isWorkspaceFeatureEnabled(workspace, "time-tracking");

  const markdown = useMemo(() => {
    const blocks: string[] = [`# ${safeText(task.title, "Untitled Task")}`];
    const body = safeText(task.description, "");
    if (body) blocks.push(body);
    if (
      task.time_blocks?.length &&
      workspace &&
      isWorkspaceFeatureEnabled(workspace, "calendar")
    ) {
      const plan = workBlocks(task);
      blocks.push(
        `## Work Blocks · ${formatDurationMinutes(plan.reduce((sum, b) => sum + b.minutes, 0))} planned\n\n${plan.map((b) => `- ${formatDueLabel(b)} · ${formatDurationMinutes(b.minutes)}`).join("\n")}`,
      );
    }
    if (task.appends?.length) {
      blocks.push(
        "---\n\n" + task.appends.map((a) => safeText(a.text)).join("\n\n"),
      );
    }
    if (subtasks.length > 0) {
      const subLines = subtasks
        .map(
          (s) =>
            `- [${s.completed_at ? "x" : " "}] ${safeText(s.title, "Untitled Task")}`,
        )
        .join("\n");
      blocks.push(
        `## Subtasks (${doneSubtasks}/${subtasks.length})\n\n${subLines}`,
      );
    }
    if (task.blocked_by?.length) {
      const depLines = task.blocked_by
        .map((depId) => {
          const dep = allTasks.find((t) => t.id === depId);
          return `- ${dep ? `${dep.completed_at ? "✅" : "🔒"} ${safeText(dep.title, "Untitled Task")}` : depId}`;
        })
        .join("\n");
      blocks.push(`## Blocked By\n\n${depLines}`);
    }
    if (extra?.attachments?.length) {
      const attLines = extra.attachments
        .map((a) =>
          a.url
            ? `- [${safeText(a.name || a.url)}](${a.url})`
            : `- ${safeText(a.name || a.id)}`,
        )
        .join("\n");
      blocks.push(`## Attachments\n\n${attLines}`);
    }
    if (urgency && urgency.parts.length > 0) {
      const breakdown = urgency.parts
        .map(
          (p) => `- ${p.label}: **${p.value > 0 ? `+${p.value}` : p.value}**`,
        )
        .join("\n");
      blocks.push(`## Urgency Breakdown (${urgency.score})\n\n${breakdown}`);
    }
    if (extra?.comments?.length) {
      const commentLines = extra.comments
        .slice(-5)
        .map(
          (c) =>
            `> **${c.author_name || "Comment"}** (${formatRelativeTimestamp(c.created_at)})\n> ${safeText(c.body)}`,
        )
        .join("\n\n");
      blocks.push(
        `## Recent Comments (${extra.comments.length})\n\n${commentLines}`,
      );
    }
    return blocks.join("\n\n");
  }, [task, workspace, subtasks, doneSubtasks, allTasks, extra, urgency]);

  const deadlineInfo = formatDeadlineCountdown(task.deadline);
  const priorityMeta = PRIORITY_META[(task.priority ?? 4) as TaskPriority];
  const energyMeta = task.energy ? ENERGY_META[task.energy] : null;

  async function toggleComplete() {
    try {
      const completing = !task.completed_at;
      const saved = await setTaskCompletion(
        client,
        task,
        completing ? Date.now() : null,
      );
      showSavedTask(saved);
      if (completing) await celebrateIfEnabled();
      await showToast({
        style: Toast.Style.Success,
        title: completing ? "Task completed" : "Task reopened",
      });
      await onRefresh();
    } catch (err) {
      await showFailureToast(err, { title: "Update failed" });
    }
  }

  async function toggleTimer() {
    try {
      if (isRunningThisTask) {
        await client.stopTimer(runningEntry);
        await showToast({ style: Toast.Style.Success, title: "Timer stopped" });
      } else {
        if (!(await startTimerForTask(client, task))) {
          void onRefresh();
          return;
        }
        await showToast({
          style: Toast.Style.Success,
          title: `Timer started: ${safeText(task.title, "Untitled Task")}`,
        });
      }
      await Promise.all([onRefresh(), revalidateExtra()]);
    } catch (err) {
      void onRefresh();
      await showFailureToast(err, { title: "Timer action failed" });
    }
  }

  async function handleDelete() {
    if (
      await confirmAlert({
        title: "Move Task to Trash?",
        message: `"${safeText(task.title, "Untitled Task")}" will be moved to Trash and can be restored within 30 days.`,
        primaryAction: {
          title: "Move to Trash",
          style: Alert.ActionStyle.Destructive,
        },
      })
    ) {
      try {
        await client.deleteTask(task.id);
        await showToast({
          style: Toast.Style.Success,
          title: "Moved to Trash",
        });
        await onRefresh();
        pop();
      } catch (err) {
        await showFailureToast(err, { title: "Delete failed" });
      }
    }
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={safeText(task.title, "Untitled Task")}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          {workspace && (
            <Detail.Metadata.Label
              title="Workspace"
              text={safeText(workspace.name)}
              icon={Icon.Building}
            />
          )}
          <Detail.Metadata.Label
            title="Project"
            text={
              project
                ? `${safeText(project.name)}${section ? ` / ${safeText(section.name)}` : ""}`
                : "Inbox"
            }
          />
          <Detail.Metadata.Label
            title="Status"
            text={
              task.completed_at
                ? `Completed (${formatRelativeTimestamp(task.completed_at)})`
                : "Open"
            }
            icon={getTaskCheckboxIcon(task, isTaskBlocked(task))}
          />
          <Detail.Metadata.Label
            title="Priority"
            text={priorityMeta.label}
            icon={{ source: priorityMeta.icon, tintColor: priorityMeta.color }}
          />
          {task.due && (
            <Detail.Metadata.Label
              title="Do-On Date"
              text={formatDueLabel(task.due)}
              icon={Icon.Calendar}
            />
          )}
          {deadlineInfo && (
            <Detail.Metadata.Label
              title="Hard Deadline"
              text={`${task.deadline} (${deadlineInfo.label})`}
              icon={{
                source: Icon.Flag,
                tintColor:
                  deadlineInfo.severity === "overdue" ||
                  deadlineInfo.severity === "today"
                    ? Color.Red
                    : deadlineInfo.severity === "soon"
                      ? Color.Orange
                      : Color.SecondaryText,
              }}
            />
          )}
          {task.start && (
            <Detail.Metadata.Label
              title="Start / Defer"
              text={
                task.start === "someday"
                  ? "Someday"
                  : `Starts ${task.start}${task.start_time ? " " + task.start_time : ""}`
              }
            />
          )}
          {(task.evening || task.day_part) && (
            <Detail.Metadata.Label
              title="Day Part"
              text={
                task.evening
                  ? "This Evening"
                  : task.day_part === "morning"
                    ? "Morning"
                    : "Afternoon"
              }
            />
          )}
          {task.sector && (
            <Detail.Metadata.Label
              title="Time Sector"
              text={formatSectorLabel(task.sector)}
            />
          )}
          {energyMeta && (
            <Detail.Metadata.Label
              title="Energy"
              text={energyMeta.label}
              icon={{ source: energyMeta.icon, tintColor: energyMeta.color }}
            />
          )}
          {(task.estimate_minutes || totalTrackedMin > 0) && (
            <Detail.Metadata.Label
              title="Time"
              text={`${totalTrackedMin > 0 ? `${formatDurationMinutes(totalTrackedMin)} tracked` : "0m tracked"}${
                task.estimate_minutes
                  ? ` / ${formatDurationMinutes(task.estimate_minutes)} est.`
                  : ""
              }${isRunningThisTask ? " · Running" : ""}`}
            />
          )}
          {task.recurrence && (
            <Detail.Metadata.Label
              title="Repeats"
              text={task.recurrence}
              icon={Icon.Repeat}
            />
          )}
          {task.billable && (
            <Detail.Metadata.Label
              title="Billable"
              text="Yes"
              icon={Icon.BankNote}
            />
          )}
          {urgency && (
            <Detail.Metadata.Label
              title="Urgency Score"
              text={String(urgency.score)}
            />
          )}
          {taskLabels.length > 0 && (
            <Detail.Metadata.TagList title="Labels">
              {taskLabels.map((l) => (
                <Detail.Metadata.TagList.Item
                  key={l.id}
                  text={safeText(l.name)}
                  color={resolveColor(l.color, Color.Blue)}
                />
              ))}
            </Detail.Metadata.TagList>
          )}
          {customFields.length > 0 && (
            <>
              <Detail.Metadata.Separator />
              {customFields.map((cf) => {
                const rawVal = task.fields?.[cf.id];
                const display =
                  rawVal === undefined || rawVal === null || rawVal === ""
                    ? "—"
                    : typeof rawVal === "boolean"
                      ? rawVal
                        ? "Yes"
                        : "No"
                      : safeText(String(rawVal));
                return (
                  <Detail.Metadata.Label
                    key={cf.id}
                    title={safeText(cf.name)}
                    text={display}
                  />
                );
              })}
            </>
          )}
          {task.origin?.url && (
            <Detail.Metadata.Link
              title="Origin"
              target={task.origin.url}
              text={safeText(task.origin.title, task.origin.kind)}
            />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Task">
            <Action
              title={task.completed_at ? "Reopen Task" : "Complete Task"}
              icon={task.completed_at ? Icon.Circle : Icon.CheckCircle}
              onAction={toggleComplete}
            />
            <Action.Push
              title="Edit Task"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={
                <TaskForm
                  mode="edit"
                  task={task}
                  workspaces={workspaces}
                  activeWorkspaceId={wsId}
                  projects={projects}
                  sections={sections}
                  labels={labels}
                  partitioner={partitioner}
                  onSaved={afterEdit}
                />
              }
            />
            <LinkPersonAction
              task={task}
              workspaceId={wsId}
              scope={client.scope}
              onRefresh={onRefresh}
            />
            <PlanWorkBlock
              task={task}
              allTasks={allTasks}
              workspace={workspace}
              scope={client.scope}
              onPlanSaved={showSavedTask}
              onRefresh={onRefresh}
            />
            {timeTrackingEnabled && (
              <Action
                title={
                  isRunningThisTask
                    ? "Stop Running Timer"
                    : "Start Time Tracker"
                }
                icon={isRunningThisTask ? Icon.Stop : Icon.Play}
                shortcut={commandShortcut("t")}
                onAction={toggleTimer}
              />
            )}
            {!isEncryptedValue(task.description) && (
              <Action.Push
                title="Append to Task Note"
                icon={Icon.Document}
                shortcut={commandShortcut("a", "shift")}
                target={
                  <AppendTaskNoteForm taskId={task.id} onAppended={onRefresh} />
                }
              />
            )}
          </ActionPanel.Section>

          <ActionPanel.Section title="Related">
            <Action.Push
              title={`Subtasks (${doneSubtasks}/${subtasks.length})`}
              icon={Icon.CheckList}
              shortcut={commandShortcut("b", "shift")}
              target={
                <TaskSubtasksView
                  parentTask={task}
                  allTasks={allTasks}
                  workspaces={workspaces}
                  projects={projects}
                  sections={sections}
                  labels={labels}
                  partitioner={partitioner}
                  onRefresh={onRefresh}
                />
              }
            />
            <Action.Push
              title={`Comments (${extra?.comments?.length ?? 0})`}
              icon={Icon.SpeechBubble}
              shortcut={commandShortcut("m")}
              target={<TaskCommentsView task={task} />}
            />
            <Action.Push
              title="Reminders"
              icon={Icon.Bell}
              shortcut={commandShortcut("b")}
              target={<TaskRemindersView task={task} />}
            />
          </ActionPanel.Section>

          <ActionPanel.Section title="Open & Share">
            <Action.OpenInBrowser
              title="Open in OpenTodo Web"
              url={getTaskWebUrl(prefs.serverUrl, task.id)}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            <Action.OpenInBrowser
              title="Open Focus Mode in OpenTodo"
              icon={Icon.Clock}
              url={getFocusWebUrl(prefs.serverUrl, task.id)}
            />
            <Action.CopyToClipboard
              title="Copy Task URL"
              content={getTaskWebUrl(prefs.serverUrl, task.id)}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action
              title="Move to Trash"
              style={Action.Style.Destructive}
              icon={Icon.Trash}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={handleDelete}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
