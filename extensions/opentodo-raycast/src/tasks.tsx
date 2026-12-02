import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { request, type Task } from "./api";

type Project = { id: string; name: string };
function dueParts(value: unknown): { date: string; time: string } {
  if (typeof value === "string") {
    const [date = "", time = ""] = value.split(/[T ]/, 2);
    return { date, time };
  }
  if (value && typeof value === "object") {
    const due = value as { date?: unknown; time?: unknown; datetime?: unknown };
    if (typeof due.date === "string")
      return {
        date: due.date,
        time: typeof due.time === "string" ? due.time : "",
      };
    if (typeof due.datetime === "string") return dueParts(due.datetime);
  }
  return { date: "", time: "" };
}

function EditTask({
  task,
  onSaved,
}: {
  task: Task;
  onSaved: (task: Task) => void;
}) {
  const { pop } = useNavigation();
  const {
    data: projectsResponse,
    isLoading: projectsLoading,
    error: projectsError,
  } = usePromise(
    async (key: string) => {
      void key;
      return request<{ projects: Project[] }>("/projects");
    },
    ["edit-task-projects"],
    {
      onError: async (error) => {
        await showFailureToast(error, { title: "Could Not Load Projects" });
      },
    },
  );
  const projects = projectsResponse?.projects ?? [];
  const existingDue = dueParts(task.due);
  async function save(v: {
    title: string;
    description: string;
    project: string;
    priority: string;
    dueDate: string;
    dueTime: string;
  }) {
    try {
      let due: unknown = null;
      if (v.dueDate) {
        const dueChanged =
          v.dueDate !== existingDue.date || v.dueTime !== existingDue.time;
        if (!dueChanged) {
          due = task.due;
        } else if (task.due && typeof task.due === "object") {
          due = { ...task.due, date: v.dueDate };
          const dueObject = due as Record<string, unknown>;
          delete dueObject.datetime;
          if (v.dueTime) dueObject.time = v.dueTime;
          else delete dueObject.time;
        } else {
          due = { date: v.dueDate, ...(v.dueTime ? { time: v.dueTime } : {}) };
        }
      }
      const updated: Task = {
        ...task,
        title: v.title,
        description: v.description || "",
        project_id: v.project || undefined,
        priority: Number(v.priority) || 0,
        due,
      };
      const saved = await request<Task>(
        `/tasks/${encodeURIComponent(task.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            title: updated.title,
            description: updated.description,
            project_id: updated.project_id ?? null,
            priority: updated.priority,
            due,
          }),
        },
      );
      onSaved(saved ?? updated);
      await showToast({ style: Toast.Style.Success, title: "Task Updated" });
      pop();
    } catch (e) {
      await showFailureToast(e, { title: "Could Not Update Task" });
    }
  }
  return (
    <Form
      isLoading={projectsLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Changes" onSubmit={save} />
        </ActionPanel>
      }
    >
      {projectsError && (
        <Form.Description
          title="Projects Unavailable"
          text="Could not load projects. The project list may be incomplete."
        />
      )}
      <Form.TextField
        id="title"
        title="Task"
        placeholder="Task title"
        defaultValue={task.title}
      />
      <Form.TextArea
        id="description"
        title="Markdown Notes"
        placeholder="Add details or notes (optional)"
        defaultValue={task.description}
      />
      <Form.Dropdown
        id="project"
        title="Project"
        defaultValue={task.project_id ?? ""}
      >
        <Form.Dropdown.Item value="" title="Inbox" />
        {projects.map((p) => (
          <Form.Dropdown.Item key={p.id} value={p.id} title={p.name} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="priority"
        title="Priority"
        defaultValue={String(task.priority ?? 0)}
      >
        {[0, 1, 2, 3, 4].map((v) => (
          <Form.Dropdown.Item
            key={v}
            value={String(v)}
            title={v === 0 ? "No Priority" : `P${v}`}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="dueDate"
        title="Due Date"
        placeholder="YYYY-MM-DD (optional)"
        defaultValue={existingDue.date}
      />
      <Form.TextField
        id="dueTime"
        title="Due Time"
        placeholder="HH:mm (optional)"
        defaultValue={existingDue.time}
      />
    </Form>
  );
}
function formatDue(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null) {
    const due = value as { date?: unknown; time?: unknown; datetime?: unknown };
    if (typeof due.date === "string")
      return `${due.date}${typeof due.time === "string" ? ` ${due.time}` : ""}`;
    if (typeof due.datetime === "string") return due.datetime;
  }
  return undefined;
}

function formatEstimate(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours
    ? `${hours}h${remainder ? ` ${remainder}m` : ""}`
    : `${remainder}m`;
}

function TaskDetail({
  initialTask,
  onComplete,
  onDelete,
  onRefresh,
}: {
  initialTask: Task;
  onComplete: (task: Task) => Promise<boolean>;
  onDelete: (task: Task) => Promise<boolean>;
  onRefresh: () => Promise<void>;
}) {
  const [task, setTask] = useState(initialTask);
  const { pop } = useNavigation();
  async function refreshTask() {
    try {
      const current = await request<Task>(
        `/tasks/${encodeURIComponent(task.id)}`,
      );
      setTask(current);
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Refresh Task" });
    }
    await onRefresh();
  }
  const due = formatDue(task.due);
  const markdown = `# ${task.title}\n\n${task.description?.trim() || "_No notes for this task._"}`;

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Priority"
            text={task.priority ? `P${task.priority}` : "None"}
          />
          {due && <Detail.Metadata.Label title="Due" text={due} />}
          {typeof task.estimate_minutes === "number" && (
            <Detail.Metadata.Label
              title="Estimate"
              text={formatEstimate(task.estimate_minutes)}
            />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title="Complete Task"
            icon={Icon.CheckCircle}
            onAction={async () => {
              if (await onComplete(task)) pop();
            }}
          />
          <Action.Push
            title="Edit Task"
            icon={Icon.Pencil}
            target={<EditTask task={task} onSaved={setTask} />}
            onPop={() => void refreshTask()}
          />
          <Action
            title="Move Task to Trash"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={async () => {
              if (await onDelete(task)) pop();
            }}
          />
          <Action
            title="Refresh Task"
            icon={Icon.ArrowClockwise}
            onAction={refreshTask}
          />
        </ActionPanel>
      }
    />
  );
}

export default function Tasks() {
  const {
    data: response,
    isLoading,
    error,
    revalidate: refresh,
  } = usePromise(
    async (key: string) => {
      void key;
      return request<{ tasks: Task[] }>("/tasks");
    },
    ["tasks"],
    {
      failureToastOptions: {
        title: "Could Not Load Tasks",
        primaryAction: {
          title: "Open Preferences",
          onAction: async () => {
            const { openExtensionPreferences } = await import("@raycast/api");
            await openExtensionPreferences();
          },
        },
      },
    },
  );
  const tasks = (response?.tasks ?? []).filter(
    (t) => !t.completed_at && !t.deleted_at,
  );
  async function complete(t: Task): Promise<boolean> {
    try {
      await request(`/tasks/${encodeURIComponent(t.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ completed_at: Date.now() }),
      });
      await showToast({
        style: Toast.Style.Success,
        title: "Task Completed",
        message: t.title,
      });
      await refresh();
      return true;
    } catch (e) {
      await showFailureToast(e, { title: "Could Not Complete Task" });
      return false;
    }
  }
  async function deleteTask(t: Task): Promise<boolean> {
    try {
      if (
        !(await confirmAlert({
          title: "Move Task to Trash?",
          message: t.title,
          primaryAction: {
            title: "Move to Trash",
            style: Alert.ActionStyle.Destructive,
          },
        }))
      ) {
        return false;
      }
      await request(`/tasks/${encodeURIComponent(t.id)}`, {
        method: "DELETE",
      });
      await showToast({
        style: Toast.Style.Success,
        title: "Task Moved to Trash",
      });
      await refresh();
      return true;
    } catch (e) {
      await showFailureToast(e, { title: "Could Not Delete Task" });
      return false;
    }
  }
  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Filter Tasks">
        <List.EmptyView
          title="Could Not Load Tasks"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => void refresh()}
              />
              <Action
                title="Open Preferences"
                icon={Icon.Gear}
                onAction={async () => {
                  const { openExtensionPreferences } =
                    await import("@raycast/api");
                  await openExtensionPreferences();
                }}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter Tasks">
      {tasks.length === 0 ? <List.EmptyView title="No Open Tasks" /> : null}
      <List.Section title={`Open Tasks · ${tasks.length}`}>
        {tasks.map((t) => (
          <List.Item
            key={t.id}
            title={t.title}
            subtitle={t.description}
            accessories={[
              ...(t.priority ? [{ text: `P${t.priority}` }] : []),
              ...(t.estimate_minutes
                ? [
                    {
                      text:
                        t.estimate_minutes < 60
                          ? `${t.estimate_minutes}m`
                          : `${Math.floor(t.estimate_minutes / 60)}h${t.estimate_minutes % 60 ? ` ${t.estimate_minutes % 60}m` : ""}`,
                    },
                  ]
                : []),
              ...(formatDue(t.due) ? [{ text: formatDue(t.due)! }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Open Task Details"
                  icon={Icon.Document}
                  target={
                    <TaskDetail
                      initialTask={t}
                      onComplete={complete}
                      onDelete={deleteTask}
                      onRefresh={async () => {
                        await refresh();
                      }}
                    />
                  }
                  onPop={() => void refresh()}
                />
                <Action
                  title="Complete Task"
                  icon={Icon.CheckCircle}
                  onAction={() => void complete(t)}
                />
                <Action
                  title="Move Task to Trash"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => void deleteTask(t)}
                />
                <Action
                  title="Refresh Tasks"
                  icon={Icon.ArrowClockwise}
                  onAction={() => void refresh()}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
