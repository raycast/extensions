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
  openExtensionPreferences,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useState } from "react";
import {
  accountKey,
  createTask,
  deleteTask,
  Energy,
  errorMessage,
  fetchAllTasks,
  isAuthError,
  NewTask,
  Priority,
  skipTask,
  Task,
  TaskPatch,
  updateTask,
} from "./api";
import {
  Bucket,
  dueBucket,
  dueDayKey,
  dueFromPicker,
  formatDue,
  isSkippable,
  pickerValue,
  postponeToTomorrow,
} from "./dates";
import { matchesQuery } from "./search";

const APP_URL = "https://app.kombine.dev/tasks";

const PRIORITIES: { value: Priority; title: string; color: Color }[] = [
  { value: "HIGH", title: "High", color: Color.Red },
  { value: "MEDIUM", title: "Medium", color: Color.Orange },
  { value: "LOW", title: "Low", color: Color.Blue },
];
const ENERGIES: { value: Energy; title: string }[] = [
  { value: "HIGH", title: "High" },
  { value: "MID", title: "Mid" },
  { value: "LOW", title: "Low" },
];
const PRIORITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

type Filter = "all" | "today" | "upcoming" | "none";
const SECTIONS: { bucket: Bucket; title: string }[] = [
  { bucket: "overdue", title: "Overdue" },
  { bucket: "today", title: "Today" },
  { bucket: "upcoming", title: "Upcoming" },
  { bucket: "none", title: "No Date" },
];

const isOpen = (t: Task) => t.status !== "DONE" && !t.is_archived && !t.deleted_at;

const dueKey = (t: Task) => (t.due_date ? dueDayKey(t.due_date, t.due_date_has_time) : "~");
const rank = (t: Task) => PRIORITY_RANK[t.priority ?? ""] ?? 3;
const instant = (t: Task) => (t.due_date && t.due_date_has_time ? new Date(t.due_date).getTime() : Infinity);

/** Due day first (no date last), then priority HIGH > MEDIUM > LOW > none, then time of day. */
function compareTasks(a: Task, b: Task): number {
  const ka = dueKey(a);
  const kb = dueKey(b);
  if (ka !== kb) return ka < kb ? -1 : 1;
  return rank(a) - rank(b) || (instant(a) === instant(b) ? 0 : instant(a) < instant(b) ? -1 : 1);
}

function inFilter(bucket: Bucket, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "today") return bucket === "overdue" || bucket === "today";
  return bucket === filter;
}

export function TaskList({ mode }: { mode: "today" | "search" }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Keyed by server + token so switching accounts never shows the previous account's cached tasks.
  const { data, isLoading, error, mutate, revalidate } = useCachedPromise(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the argument only keys the cache
    (_account: string) => fetchAllTasks(),
    [accountKey()],
    {
      onError: (e) => {
        if (!isAuthError(e)) showFailureToast(e, { title: "Could not load tasks" });
      },
    },
  );

  if (isAuthError(error)) return <AuthErrorView message={errorMessage(error)} />;
  if (error && !data) return <LoadErrorView message={errorMessage(error)} onRetry={revalidate} />;

  const now = new Date();
  const tasks = (data ?? [])
    .filter(isOpen)
    .map((task) => ({ task, bucket: dueBucket(task, now) }))
    .filter(({ bucket }) => (mode === "today" ? bucket === "overdue" || bucket === "today" : inFilter(bucket, filter)))
    .filter(({ task }) => matchesQuery(task, query))
    .sort((a, b) => compareTasks(a.task, b.task));

  async function run(title: string, update: Promise<unknown>, optimistic: (tasks: Task[]) => Task[]) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `${title}…` });
    try {
      await mutate(update, { optimisticUpdate: (current) => optimistic(current ?? []) });
      toast.style = Toast.Style.Success;
      toast.title = title;
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = `${title} failed`;
      toast.message = errorMessage(e);
    }
  }
  const patchLocal = (id: string, patch: Partial<Task>) => (all: Task[]) =>
    all.map((t) => (t.id === id ? { ...t, ...patch } : t));
  const update = (task: Task, title: string, patch: TaskPatch) =>
    run(title, updateTask(task.id, patch), patchLocal(task.id, patch));

  function actions(task: Task) {
    return (
      <ActionPanel>
        <Action
          title="Complete"
          icon={Icon.CheckCircle}
          onAction={() => update(task, "Completed", { status: "DONE" })}
        />
        {isSkippable(task) && (
          <Action
            title="Skip"
            icon={Icon.Forward}
            shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
            onAction={() =>
              // The server decides where a skip lands (recurring tasks advance); revalidate shows it.
              run("Skipped", skipTask(task.id), patchLocal(task.id, postponeToTomorrow(task)))
            }
          />
        )}
        <Action
          title="Postpone to Tomorrow"
          icon={Icon.ArrowRight}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => update(task, "Postponed to tomorrow", postponeToTomorrow(task))}
        />
        <ActionPanel.Submenu
          title="Set Priority"
          icon={Icon.Exclamationmark}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
        >
          {PRIORITIES.map((p) => (
            <Action
              key={p.value}
              title={p.title}
              icon={{ source: Icon.Circle, tintColor: p.color }}
              onAction={() => update(task, `Priority: ${p.title}`, { priority: p.value })}
            />
          ))}
          <Action
            title="None"
            icon={Icon.Circle}
            onAction={() => update(task, "Priority cleared", { priority: null })}
          />
        </ActionPanel.Submenu>
        <ActionPanel.Submenu title="Set Energy" icon={Icon.Bolt} shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}>
          {ENERGIES.map((e) => (
            <Action
              key={e.value}
              title={e.title}
              icon={Icon.Bolt}
              onAction={() => update(task, `Energy: ${e.title}`, { energy_level: e.value })}
            />
          ))}
          <Action
            title="None"
            icon={Icon.Circle}
            onAction={() => update(task, "Energy cleared", { energy_level: null })}
          />
        </ActionPanel.Submenu>
        <Action.Push
          title="Edit Task"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<TaskForm task={task} onSaved={revalidate} />}
        />
        <Action.OpenInBrowser title="Open in Kombine" url={APP_URL} shortcut={Keyboard.Shortcut.Common.Open} />
        <Action
          title="Delete"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            const confirmed = await confirmAlert({
              title: "Delete task?",
              message: task.title,
              primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
            });
            if (confirmed) await run("Deleted", deleteTask(task.id), (all) => all.filter((t) => t.id !== task.id));
          }}
        />
      </ActionPanel>
    );
  }

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search title, description, #tag"
      searchBarAccessory={
        mode === "search" ? (
          <List.Dropdown tooltip="Filter" value={filter} onChange={(v) => setFilter(v as Filter)}>
            <List.Dropdown.Item title="All" value="all" />
            <List.Dropdown.Item title="Today" value="today" />
            <List.Dropdown.Item title="Upcoming" value="upcoming" />
            <List.Dropdown.Item title="No Date" value="none" />
          </List.Dropdown>
        ) : undefined
      }
    >
      {/* No empty view until the first load finishes, so "Nothing due" doesn't flash. */}
      {!(isLoading && !data) && (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title={mode === "today" ? "Nothing due today" : "No matching tasks"}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open in Kombine" url={APP_URL} />
            </ActionPanel>
          }
        />
      )}
      {SECTIONS.map(({ bucket, title }) => (
        <List.Section key={bucket} title={title}>
          {tasks
            .filter((t) => t.bucket === bucket)
            .map(({ task }) => (
              <List.Item
                key={task.id}
                title={task.title}
                icon={task.status === "IN_PROGRESS" ? Icon.CircleProgress50 : Icon.Circle}
                accessories={accessories(task, bucket === "overdue", now)}
                actions={actions(task)}
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}

function accessories(task: Task, overdue: boolean, now: Date): List.Item.Accessory[] {
  const result: List.Item.Accessory[] = (task.tags ?? []).map((tag) => ({ tag: `#${tag}` }));
  const priority = PRIORITIES.find((p) => p.value === task.priority);
  if (priority) result.push({ tag: { value: priority.title, color: priority.color }, tooltip: "Priority" });
  const energy = ENERGIES.find((e) => e.value === task.energy_level);
  if (energy) result.push({ icon: Icon.Bolt, text: energy.title, tooltip: "Energy" });
  if (task.due_date) {
    result.push({
      icon: Icon.Calendar,
      text: { value: formatDue(task, now), color: overdue ? Color.Red : undefined },
      tooltip: overdue ? "Overdue" : "Due",
    });
  }
  return result;
}

function AuthErrorView({ message }: { message: string }) {
  return (
    <List>
      <List.EmptyView
        icon={Icon.Key}
        title="Set your Kombine token"
        description={`${message}. Add a Personal Access Token with Tasks read & write in the extension preferences.`}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            <Action.OpenInBrowser title="Create Token in Kombine" url="https://app.kombine.dev" />
          </ActionPanel>
        }
      />
    </List>
  );
}

function LoadErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <List>
      <List.EmptyView
        icon={Icon.Warning}
        title="Could not load tasks"
        description={message}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}

interface FormValues {
  title: string;
  priority: string;
  energy: string;
  due: Date | null;
  tags: string;
}

const parseTags = (s: string) => [
  ...new Set(
    s
      .split(/[\s,]+/)
      .map((t) => t.replace(/^#+/, ""))
      .filter(Boolean),
  ),
];

/** Create a task, or edit one when `task` is given (sending only the changed fields). */
export function TaskForm({ task, onSaved }: { task?: Task; onSaved?: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<FormValues>({
    onSubmit: submit,
    initialValues: {
      title: task?.title ?? "",
      priority: task?.priority ?? "",
      energy: task?.energy_level ?? "",
      due: task ? pickerValue(task) : null,
      tags: (task?.tags ?? []).join(", "),
    },
    validation: {
      title: (v) => (v?.trim() ? undefined : "Title is required"),
    },
  });

  async function submit(values: FormValues) {
    const title = values.title.trim();
    const priority = (values.priority || null) as Priority | null;
    const energy = (values.energy || null) as Energy | null;
    const due = dueFromPicker(values.due, Form.DatePicker.isFullDay(values.due));
    const tags = parseTags(values.tags);
    const toast = await showToast({ style: Toast.Style.Animated, title: task ? "Saving…" : "Creating…" });
    try {
      if (task) {
        const patch: TaskPatch = {};
        if (title !== task.title) patch.title = title;
        if (priority !== task.priority) patch.priority = priority;
        if (energy !== task.energy_level) patch.energy_level = energy;
        if (due.due_date_has_time !== task.due_date_has_time || !sameInstant(due.due_date, task.due_date)) {
          patch.due_date = due.due_date;
          patch.due_date_has_time = due.due_date_has_time;
        }
        if (tags.join("\n") !== (task.tags ?? []).join("\n")) patch.tags = tags;
        if (Object.keys(patch).length) await updateTask(task.id, patch);
      } else {
        const body: NewTask = { id: randomUUID(), title, status: "TODO" };
        if (tags.length) body.tags = tags;
        if (priority) body.priority = priority;
        if (energy) body.energy_level = energy;
        if (due.due_date) Object.assign(body, due);
        await createTask(body);
      }
      onSaved?.();
      if (task) {
        toast.style = Toast.Style.Success;
        toast.title = "Saved";
        pop();
      } else {
        await toast.hide();
        await showHUD(`Added: ${title}`, { clearRootSearch: true, popToRootType: PopToRootType.Immediate });
      }
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = task ? "Save failed" : "Create failed";
      toast.message = errorMessage(e);
    }
  }

  return (
    <Form
      navigationTitle={task ? "Edit Task" : undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={task ? "Save Task" : "Create Task"} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="What needs doing?" {...itemProps.title} />
      <Form.Dropdown title="Priority" {...itemProps.priority}>
        <Form.Dropdown.Item value="" title="None" />
        {PRIORITIES.map((p) => (
          <Form.Dropdown.Item key={p.value} value={p.value} title={p.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown title="Energy" {...itemProps.energy}>
        <Form.Dropdown.Item value="" title="None" />
        {ENERGIES.map((e) => (
          <Form.Dropdown.Item key={e.value} value={e.value} title={e.title} />
        ))}
      </Form.Dropdown>
      <Form.DatePicker title="Due Date" type={Form.DatePicker.Type.DateTime} {...itemProps.due} />
      <Form.TextField
        title="Tags"
        placeholder="work, home"
        info="Separate tags with commas or spaces"
        {...itemProps.tags}
      />
    </Form>
  );
}

function sameInstant(a: string | null, b: string | null): boolean {
  return a === null || b === null ? a === b : new Date(a).getTime() === new Date(b).getTime();
}
