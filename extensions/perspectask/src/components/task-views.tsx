import type PerspecTask from "@perspectask/sdk";
import type { KpiEntry, PullRequest, Task } from "@perspectask/sdk";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { accountKey, clientFor, taskUrl, unwrap } from "../lib/api";
import {
  childIds,
  DEADLINE_OPTIONS,
  deadlineLabel,
  findTask,
  isDone,
  isOverdue,
  PRIORITY_LABELS,
  STATUS_LABELS,
  STATUSES,
  statusOf,
  TaskPriority,
  TaskStatus,
  buildEditTaskRequest,
  compareTasks,
  taskTitle,
  validateTaskForm,
} from "../lib/tasks";
import { describeChange, formatDuration } from "../lib/time";
import { PICK_OPTIONS, pickedPeriodLabel, resolveDeadline } from "../lib/deadline";
import { launchCreateTask } from "./launch-command";
import { ListLoadError } from "./load-error";
import { runWithToast, shiftShortcut } from "./run";
import { useTasks } from "./use-tasks";

export interface TaskContext {
  client: PerspecTask;
  tasksById: Map<string, Task>;
  runningTaskId?: string;
  refresh: () => void;
}

const STATUS_COLORS: Record<TaskStatus, Color> = {
  ACTIVE: Color.SecondaryText,
  READY: Color.Blue,
  IN_PROGRESS: Color.Orange,
  WAITING: Color.Yellow,
  DELEGATED: Color.Purple,
  COMPLETED: Color.Green,
  CANCELLED: Color.SecondaryText,
};

const STATUS_ICONS: Record<TaskStatus, Icon> = {
  ACTIVE: Icon.Circle,
  READY: Icon.CircleEllipsis,
  IN_PROGRESS: Icon.CircleProgress50,
  WAITING: Icon.Clock,
  DELEGATED: Icon.Person,
  COMPLETED: Icon.CheckCircle,
  CANCELLED: Icon.XMarkCircle,
};

const PRIORITY_COLORS: Record<TaskPriority, Color> = {
  0: Color.SecondaryText,
  1: Color.Red,
  2: Color.Orange,
  3: Color.Blue,
};

export function statusIcon(status: TaskStatus) {
  return { source: STATUS_ICONS[status], tintColor: STATUS_COLORS[status] };
}

function taskAccessories(task: Task, runningTaskId?: string): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (runningTaskId && task.id === runningTaskId) {
    accessories.push({ icon: { source: Icon.Stopwatch, tintColor: Color.Green }, tooltip: "Timer running" });
  }
  if (task.priority === 1) {
    accessories.push({
      icon: { source: Icon.Exclamationmark, tintColor: PRIORITY_COLORS[1] },
      tooltip: "High priority",
    });
  }
  if (task.deadline) {
    accessories.push({
      text: { value: deadlineLabel(task.deadline), color: isOverdue(task) ? Color.Red : undefined },
      tooltip: isOverdue(task) ? "Overdue" : "Deadline",
    });
  }
  return accessories;
}

export function TaskDetail({ task, tasksById }: { task: Task; tasksById: Map<string, Task> }) {
  const status = statusOf(task);
  const parents = (task.parents ?? []).map((id) => findTask(tasksById, id)).filter(Boolean) as Task[];
  const blockers = (task.blocked_by ?? []).map((id) => findTask(tasksById, id)).filter(Boolean) as Task[];
  return (
    <List.Item.Detail
      markdown={`## ${taskTitle(task)}\n\n${task.description?.trim() ? task.description : "_No description_"}`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Status">
            <List.Item.Detail.Metadata.TagList.Item text={STATUS_LABELS[status]} color={STATUS_COLORS[status]} />
          </List.Item.Detail.Metadata.TagList>
          <List.Item.Detail.Metadata.Label title="Priority" text={PRIORITY_LABELS[task.priority ?? 0]} />
          <List.Item.Detail.Metadata.Label
            title="Deadline"
            text={task.deadline ? deadlineLabel(task.deadline) : "No deadline"}
            icon={isOverdue(task) ? { source: Icon.ExclamationMark, tintColor: Color.Red } : undefined}
          />
          {task.completion && <List.Item.Detail.Metadata.Label title="Subtasks Done" text={task.completion} />}
          {task.worked_time ? (
            <List.Item.Detail.Metadata.Label title="Time Tracked" text={formatDuration(task.worked_time)} />
          ) : null}
          {parents.length > 0 && (
            <List.Item.Detail.Metadata.TagList title="Parent Tasks">
              {parents.map((parent) => (
                <List.Item.Detail.Metadata.TagList.Item key={parent.id} text={taskTitle(parent)} />
              ))}
            </List.Item.Detail.Metadata.TagList>
          )}
          {childIds(task).length > 0 && (
            <List.Item.Detail.Metadata.Label title="Subtasks" text={String(childIds(task).length)} />
          )}
          {blockers.length > 0 && (
            <List.Item.Detail.Metadata.TagList title="Blocked By">
              {blockers.map((blocker) => (
                <List.Item.Detail.Metadata.TagList.Item key={blocker.id} text={taskTitle(blocker)} color={Color.Red} />
              ))}
            </List.Item.Detail.Metadata.TagList>
          )}
          {task.pr_token && <List.Item.Detail.Metadata.Label title="PR Token" text={task.pr_token} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

export function TaskListItem({ task, context }: { task: Task; context: TaskContext }) {
  const status = statusOf(task);
  return (
    <List.Item
      id={task.id}
      icon={statusIcon(status)}
      title={taskTitle(task)}
      keywords={[STATUS_LABELS[status], task.pr_token ?? "", task.id ?? ""]}
      accessories={taskAccessories(task, context.runningTaskId)}
      detail={<TaskDetail task={task} tasksById={context.tasksById} />}
      actions={<TaskActions task={task} context={context} />}
    />
  );
}

export function TaskActions({ task, context }: { task: Task; context: TaskContext }) {
  const { client, runningTaskId, refresh } = context;
  const id = task.id as string;
  const title = taskTitle(task);
  const hasChildren = childIds(task).length > 0;
  const isRunning = runningTaskId === id;

  const update = async (body: Parameters<PerspecTask["tasks"]["update"]>[1], progress: string, done: string) => {
    if (await runWithToast(progress, done, "Could not update the task", () => unwrap(client.tasks.update(id, body)))) {
      refresh();
    }
  };

  const cancelTask = async () => {
    const confirmed = await confirmAlert({
      title: "Cancel this task?",
      message: title,
      primaryAction: { title: "Cancel Task", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await update({ status: "CANCELLED" }, "Canceling…", "Task canceled");
  };

  const toggleTimer = async () => {
    const ok = isRunning
      ? await runWithToast("Stopping timer…", "Timer stopped", "Could not stop the timer", () =>
          unwrap(client.timers.stop()),
        )
      : await runWithToast("Starting timer…", `Timer started on ${title}`, "Could not start the timer", () =>
          unwrap(client.timers.start(id)),
        );
    if (ok) refresh();
  };

  return (
    <ActionPanel title={title}>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open in PerspecTask" url={taskUrl(id)} />
        <Action.CopyToClipboard title="Copy Task Link" content={taskUrl(id)} />
        {hasChildren && (
          <Action.Push
            title="Show Subtasks"
            icon={Icon.List}
            target={<SubtasksView parent={task} context={context} />}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Update">
        {!isDone(task) && (
          <Action
            title="Mark as Completed"
            icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
            shortcut={shiftShortcut("d")}
            onAction={() => update({ status: "COMPLETED" }, "Completing…", "Task completed")}
          />
        )}
        {!isDone(task) && (
          <Action
            title={isRunning ? "Stop Timer" : "Start Timer"}
            icon={isRunning ? Icon.Stop : Icon.Play}
            shortcut={shiftShortcut("t")}
            onAction={toggleTimer}
          />
        )}
        <ActionPanel.Submenu title="Set Status" icon={Icon.Circle} shortcut={shiftShortcut("s")}>
          {STATUSES.filter((value) => value !== statusOf(task)).map((value) => (
            <Action
              key={value}
              title={STATUS_LABELS[value]}
              icon={statusIcon(value)}
              onAction={() =>
                value === "CANCELLED"
                  ? cancelTask()
                  : update({ status: value }, "Updating status…", `Status set to ${STATUS_LABELS[value]}`)
              }
            />
          ))}
        </ActionPanel.Submenu>
        <ActionPanel.Submenu title="Set Priority" icon={Icon.Exclamationmark} shortcut={shiftShortcut("p")}>
          {([1, 2, 3, 0] as TaskPriority[]).map((value) => (
            <Action
              key={value}
              title={PRIORITY_LABELS[value]}
              icon={{ source: Icon.Dot, tintColor: PRIORITY_COLORS[value] }}
              onAction={() =>
                update({ priority: value }, "Updating priority…", `Priority set to ${PRIORITY_LABELS[value]}`)
              }
            />
          ))}
        </ActionPanel.Submenu>
        <ActionPanel.Submenu title="Set Deadline" icon={Icon.Calendar} shortcut={shiftShortcut("y")}>
          <Action.Push
            title="Pick a Day, Week, Month…"
            icon={Icon.Calendar}
            target={<DeadlineForm task={task} context={context} />}
          />
          {DEADLINE_OPTIONS.map((option) => (
            <Action
              key={option.value || "none"}
              title={option.title}
              icon={option.value ? Icon.Calendar : Icon.XMarkCircle}
              onAction={() =>
                update(
                  { deadline: option.value || null },
                  "Updating deadline…",
                  option.value ? `Deadline set to ${option.title}` : "Deadline removed",
                )
              }
            />
          ))}
        </ActionPanel.Submenu>
        <Action.Push
          title="Edit Task"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<EditTaskForm task={task} context={context} />}
        />
        <Action.Push
          title="Add Parent Task"
          icon={Icon.ArrowUpCircle}
          target={<ParentPicker task={task} context={context} />}
        />
        {(task.parents ?? []).length > 0 && (
          <ActionPanel.Submenu title="Remove Parent Task" icon={Icon.MinusCircle}>
            {(task.parents ?? []).map((parentId) => {
              const parent = findTask(context.tasksById, parentId);
              return (
                <Action
                  key={parentId}
                  title={parent ? taskTitle(parent) : `Task ${parentId}`}
                  onAction={() =>
                    update({ remove_parent: parentId }, "Removing parent…", "Removed from the parent task")
                  }
                />
              );
            })}
          </ActionPanel.Submenu>
        )}
        <Action
          title="Add Subtask"
          icon={Icon.PlusCircle}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => launchCreateTask({ parentId: id })}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="More">
        <Action.Push
          title="Show History"
          icon={Icon.Clock}
          target={<TaskHistoryView task={task} context={context} />}
        />
        <Action.Push title="Show KPIs" icon={Icon.LineChart} target={<KpisView task={task} context={context} />} />
        <Action.Push
          title="Show Pull Requests"
          icon={Icon.Code}
          target={<PullRequestsView task={task} context={context} />}
        />
        <Action.CopyToClipboard title="Copy Task ID" content={id} shortcut={Keyboard.Shortcut.Common.Copy} />
        {task.pr_token && <Action.CopyToClipboard title="Copy PR Token" content={task.pr_token} />}
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={refresh}
        />
        {!isDone(task) && (
          <Action
            title="Cancel Task"
            icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={cancelTask}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );
}

export function SubtasksView({ parent, context }: { parent: Task; context: TaskContext }) {
  const { tasks, tasksById, isLoading, error, revalidate } = useTasks(context.client);
  const live: TaskContext = {
    ...context,
    tasksById,
    refresh: () => {
      revalidate();
      context.refresh();
    },
  };
  const current = findTask(tasksById, parent.id) ?? parent;
  const children = childIds(current)
    .map((id) => findTask(tasksById, id))
    .filter((task): task is Task => Boolean(task) && !task?.encrypted)
    .sort(compareTasks);
  return (
    <List
      isLoading={isLoading}
      navigationTitle={taskTitle(parent)}
      isShowingDetail={children.length > 0}
      searchBarPlaceholder="Search subtasks"
    >
      {error && tasks.length === 0 ? (
        <ListLoadError title="Could not load the subtasks" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.List} title="No subtasks to show" />
      )}
      {children.map((task) => (
        <TaskListItem key={task.id} task={task} context={live} />
      ))}
    </List>
  );
}

export function EditTaskForm({ task, context }: { task: Task; context: TaskContext }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, setValidationError } = useForm<{ title: string; description: string }>({
    initialValues: { title: task.title ?? "", description: task.description ?? "" },
    validation: { title: (value) => validateTaskForm({ title: value ?? "" }).title },
    async onSubmit(values) {
      if (!values.description.trim() && task.description?.trim()) {
        setValidationError("description", "Write a description, or clear it in the PerspecTask app");
        return;
      }
      const body = buildEditTaskRequest(task, values);
      if (!body) {
        pop();
        return;
      }
      const ok = await runWithToast("Saving…", "Task updated", "Could not update the task", () =>
        unwrap(context.client.tasks.update(task.id as string, body)),
      );
      if (ok) {
        context.refresh();
        pop();
      }
    },
  });
  return (
    <Form
      navigationTitle={`Edit ${taskTitle(task)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Task" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="What needs doing?" {...itemProps.title} />
      <Form.TextArea title="Description" placeholder="Details, links, notes" {...itemProps.description} />
    </Form>
  );
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function TaskHistoryView({ task, context }: { task: Task; context: TaskContext }) {
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (account: string, id: string) => unwrap(clientFor(account).tasks.history.get(id)),
    [accountKey(context.client), task.id as string],
    {
      failureToastOptions: { title: "Could not load the history" },
    },
  );
  return (
    <List isLoading={isLoading} navigationTitle={`History of ${taskTitle(task)}`} searchBarPlaceholder="Search changes">
      {error && data.length === 0 ? (
        <ListLoadError title="Could not load the history" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.Clock} title="No changes recorded" />
      )}
      {data.map((entry, index) => (
        <List.Item
          key={`${entry.at}-${index}`}
          icon={Icon.Clock}
          title={entry.encrypted ? "Encrypted change" : describeChange(entry)}
          subtitle={entry.reason}
          accessories={[{ date: new Date(entry.at), tooltip: formatDateTime(entry.at) }]}
        />
      ))}
    </List>
  );
}

function kpiTitle(entry: KpiEntry) {
  if (entry.encrypted) return "Encrypted entry";
  const value = typeof entry.value === "number" ? entry.value.toLocaleString() : "";
  return entry.kind === "target" ? `Target: ${value}` : value;
}

export function KpisView({ task, context }: { task: Task; context: TaskContext }) {
  const id = task.id as string;
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (account: string, taskId: string) => unwrap(clientFor(account).tasks.kpis.list(taskId)),
    [accountKey(context.client), id],
    {
      failureToastOptions: { title: "Could not load the KPIs" },
    },
  );
  const entries = [...data].reverse();

  const remove = async (entry: KpiEntry) => {
    const confirmed = await confirmAlert({
      title: "Delete this KPI entry?",
      message: kpiTitle(entry),
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    if (
      await runWithToast("Deleting…", "Entry deleted", "Could not delete the entry", () =>
        unwrap(context.client.tasks.kpis.delete(id, entry.id)),
      )
    ) {
      revalidate();
    }
  };

  const addActions = (
    <>
      <Action.Push
        title="Add Reading"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<KpiForm taskId={id} kind="actual" context={context} onSaved={revalidate} />}
      />
      <Action.Push
        title="Add Target"
        icon={Icon.BullsEye}
        target={<KpiForm taskId={id} kind="target" context={context} onSaved={revalidate} />}
      />
    </>
  );

  return (
    <List isLoading={isLoading} navigationTitle={`KPIs of ${taskTitle(task)}`} searchBarPlaceholder="Search entries">
      {error && data.length === 0 ? (
        <ListLoadError title="Could not load the KPIs" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.LineChart}
          title="No KPI entries yet"
          description="Add a target to aim for, then log readings as you go."
          actions={<ActionPanel>{addActions}</ActionPanel>}
        />
      )}
      {entries.map((entry) => (
        <List.Item
          key={entry.id}
          icon={entry.kind === "target" ? Icon.BullsEye : Icon.LineChart}
          title={kpiTitle(entry)}
          accessories={entry.at ? [{ date: new Date(entry.at), tooltip: formatDateTime(entry.at) }] : []}
          actions={
            <ActionPanel>
              {addActions}
              <Action
                title="Delete Entry"
                icon={{ source: Icon.Trash, tintColor: Color.Red }}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => remove(entry)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function KpiForm({
  taskId,
  kind,
  context,
  onSaved,
}: {
  taskId: string;
  kind: "target" | "actual";
  context: TaskContext;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ value: string; at: Date | null }>({
    initialValues: { value: "", at: kind === "actual" ? new Date() : null },
    validation: {
      value: (value) => (value && Number.isFinite(Number(value)) ? undefined : "Enter a number"),
      at: (value) => (kind === "actual" && !value ? "Pick when you measured it" : undefined),
    },
    async onSubmit(values) {
      const body = { kind, value: Number(values.value), ...(values.at ? { at: values.at.toISOString() } : {}) };
      const ok = await runWithToast(
        "Saving…",
        kind === "target" ? "Target added" : "Reading added",
        "Could not save the entry",
        () => unwrap(context.client.tasks.kpis.create(taskId, body)),
      );
      if (ok) {
        onSaved();
        pop();
      }
    },
  });
  return (
    <Form
      navigationTitle={kind === "target" ? "Add Target" : "Add Reading"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={kind === "target" ? "Add Target" : "Add Reading"} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Value" placeholder="42000" {...itemProps.value} />
      <Form.DatePicker
        title={kind === "target" ? "Reach By" : "Measured At"}
        info={kind === "target" ? "Optional" : undefined}
        {...itemProps.at}
      />
    </Form>
  );
}

const PR_STATE_COLORS: Record<PullRequest["state"], Color> = {
  open: Color.Green,
  merged: Color.Purple,
  closed: Color.Red,
};

export function PullRequestsView({ task, context }: { task: Task; context: TaskContext }) {
  const id = task.id as string;
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (account: string, taskId: string) => unwrap(clientFor(account).tasks.pullRequests.list(taskId)),
    [accountKey(context.client), id],
    {
      failureToastOptions: { title: "Could not load the pull requests" },
    },
  );

  const unlink = async (pr: PullRequest) => {
    const confirmed = await confirmAlert({
      title: "Unlink this pull request?",
      message: `${pr.repo}#${pr.number}`,
      primaryAction: { title: "Unlink", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    if (
      await runWithToast("Unlinking…", "Pull request unlinked", "Could not unlink the pull request", () =>
        unwrap(context.client.tasks.pullRequests.unlink(id, pr.id)),
      )
    ) {
      revalidate();
    }
  };

  const linkAction = (
    <Action.Push
      title="Link Pull Request"
      icon={Icon.Link}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<LinkPullRequestForm taskId={id} context={context} onSaved={revalidate} />}
    />
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Pull Requests of ${taskTitle(task)}`}
      searchBarPlaceholder="Search pull requests"
    >
      {error && data.length === 0 ? (
        <ListLoadError title="Could not load the pull requests" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Code}
          title="No linked pull requests"
          description={
            task.pr_token
              ? `Put ${task.pr_token} in a branch name or PR title and it links itself, or link one by URL.`
              : "Link a pull request by its URL."
          }
          actions={<ActionPanel>{linkAction}</ActionPanel>}
        />
      )}
      {data.map((pr) => (
        <List.Item
          key={pr.id}
          icon={{ source: Icon.Code, tintColor: PR_STATE_COLORS[pr.state] }}
          title={pr.title}
          subtitle={`${pr.repo}#${pr.number}`}
          accessories={[
            ...(pr.checks ? [{ text: `Checks: ${pr.checks}` }] : []),
            ...(pr.review ? [{ text: pr.review === "approved" ? "Approved" : "Changes requested" }] : []),
            { tag: { value: pr.draft ? "draft" : pr.state, color: PR_STATE_COLORS[pr.state] } },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Pull Request" url={pr.url} />
              {pr.preview_url && <Action.OpenInBrowser title="Open Preview" url={pr.preview_url} />}
              <Action.CopyToClipboard title="Copy URL" content={pr.url} shortcut={Keyboard.Shortcut.Common.Copy} />
              {linkAction}
              <Action
                title="Unlink Pull Request"
                icon={{ source: Icon.Trash, tintColor: Color.Red }}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => unlink(pr)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function LinkPullRequestForm({
  taskId,
  context,
  onSaved,
}: {
  taskId: string;
  context: TaskContext;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ url: string }>({
    initialValues: { url: "" },
    validation: {
      url: (value) =>
        value && /^(https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+|[^/\s]+\/[^#\s]+#\d+)$/.test(value.trim())
          ? undefined
          : "Paste a GitHub pull request URL or owner/repo#12",
    },
    async onSubmit(values) {
      const ok = await runWithToast("Linking…", "Pull request linked", "Could not link the pull request", () =>
        unwrap(context.client.tasks.pullRequests.link(taskId, values.url.trim())),
      );
      if (ok) {
        onSaved();
        pop();
      }
    },
  });
  return (
    <Form
      navigationTitle="Link Pull Request"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Link Pull Request" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Pull Request"
        placeholder="https://github.com/owner/repo/pull/12"
        info="Needs the PerspecTask GitHub app on the repository."
        {...itemProps.url}
      />
    </Form>
  );
}

/** Every other open task, so the user can search for the one to put this task under. */
export function ParentPicker({ task, context }: { task: Task; context: TaskContext }) {
  const { pop } = useNavigation();
  const { tasks, isLoading, error, revalidate } = useTasks(context.client, { includeDone: false });
  const current = new Set(task.parents ?? []);
  const candidates = tasks
    .filter((candidate) => !candidate.encrypted && candidate.id !== task.id && !current.has(candidate.id as string))
    .sort(compareTasks);

  const choose = async (parent: Task) => {
    const ok = await runWithToast(
      "Adding parent…",
      `Added under ${taskTitle(parent)}`,
      "Could not add the parent task",
      () => unwrap(context.client.tasks.update(task.id as string, { add_parent: parent.id as string })),
    );
    if (ok) {
      context.refresh();
      pop();
    }
  };

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Add Parent to ${taskTitle(task)}`}
      searchBarPlaceholder="Search for the parent task"
    >
      {error && tasks.length === 0 ? (
        <ListLoadError title="Could not load your tasks" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.ArrowUpCircle} title="No other open tasks" />
      )}
      {candidates.map((candidate) => (
        <List.Item
          key={candidate.id}
          icon={statusIcon(statusOf(candidate))}
          title={taskTitle(candidate)}
          accessories={candidate.deadline ? [{ text: deadlineLabel(candidate.deadline) }] : []}
          actions={
            <ActionPanel>
              <Action title="Add as Parent" icon={Icon.ArrowUpCircle} onAction={() => choose(candidate)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function DeadlineForm({ task, context }: { task: Task; context: TaskContext }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, values } = useForm<{ period: string; date: Date | null }>({
    initialValues: { period: "pick:week", date: new Date() },
    validation: { date: (value) => (value ? undefined : "Pick a date") },
    async onSubmit(formValues) {
      const deadline = resolveDeadline(formValues.period, formValues.date);
      if (!deadline) return;
      const ok = await runWithToast(
        "Updating deadline…",
        `Deadline set to ${deadlineLabel(deadline)}`,
        "Could not update the deadline",
        () => unwrap(context.client.tasks.update(task.id as string, { deadline })),
      );
      if (ok) {
        context.refresh();
        pop();
      }
    },
  });
  const label = pickedPeriodLabel(values.period, values.date);
  return (
    <Form
      navigationTitle={`Deadline of ${taskTitle(task)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Set Deadline" icon={Icon.Calendar} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Period" {...itemProps.period}>
        {PICK_OPTIONS.map((option) => (
          <Form.Dropdown.Item
            key={option.value}
            value={option.value}
            title={option.title.replace("Pick a ", "").replace("…", "")}
          />
        ))}
      </Form.Dropdown>
      <Form.DatePicker
        title={PICK_OPTIONS.find((option) => option.value === values.period)?.dateTitle ?? "Date"}
        type={Form.DatePicker.Type.Date}
        {...itemProps.date}
      />
      <Form.Description text={label ? `Due: ${label}` : "Pick a date to set the period"} />
    </Form>
  );
}
