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
import { useEffect, useState } from "react";
import { request, type Task } from "./api";

type Project = { id: string; name: string };
function EditTask({ task }: { task: Task }) {
  const { pop } = useNavigation();
  const [projects, setProjects] = useState<Project[]>([]);
  useEffect(() => {
    void request<{ projects: Project[] }>("/projects").then((r) =>
      setProjects(r.projects),
    );
  }, []);
  async function save(v: {
    title: string;
    description: string;
    project: string;
    priority: string;
    due: string;
  }) {
    try {
      await request(`/tasks/${encodeURIComponent(task.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: v.title,
          description: v.description || "",
          project_id: v.project || null,
          priority: Number(v.priority) || 0,
          ...(v.due ? { due: { date: v.due } } : { due: null }),
        }),
      });
      await showToast({ style: Toast.Style.Success, title: "Task Updated" });
      pop();
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Update Task",
        message: String(e),
      });
    }
  }
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Changes" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Task" defaultValue={task.title} />
      <Form.TextArea
        id="description"
        title="Markdown Notes"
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
        id="due"
        title="Due Date (YYYY-MM-DD)"
        defaultValue={typeof task.due === "string" ? task.due : ""}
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
  task,
  onComplete,
  onDelete,
  onRefresh,
}: {
  task: Task;
  onComplete: (task: Task) => Promise<boolean>;
  onDelete: (task: Task) => Promise<boolean>;
  onRefresh: () => Promise<void>;
}) {
  const { pop } = useNavigation();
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
            target={<EditTask task={task} />}
            onPop={onRefresh}
          />
          <Action
            title="Move Task to Trash"
            style={Action.Style.Destructive}
            onAction={async () => {
              if (await onDelete(task)) pop();
            }}
          />
          <Action title="Refresh Task" onAction={onRefresh} />
        </ActionPanel>
      }
    />
  );
}

export default function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  async function refresh() {
    setLoading(true);
    try {
      const r = await request<{ tasks: Task[] }>("/tasks");
      setTasks(r.tasks.filter((t) => !t.completed_at && !t.deleted_at));
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Load Tasks",
        message: String(e),
      });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function complete(t: Task): Promise<boolean> {
    try {
      await request(`/tasks/${encodeURIComponent(t.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ completed_at: Date.now() }),
      });
      setTasks((a) => a.filter((x) => x.id !== t.id));
      await showToast({
        style: Toast.Style.Success,
        title: "Task Completed",
        message: t.title,
      });
      return true;
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Complete Task",
        message: String(e),
      });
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
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Delete Task",
        message: String(e),
      });
      return false;
    }
  }
  return (
    <List isLoading={loading} searchBarPlaceholder="Filter Tasks">
      <List.EmptyView title="No Open Tasks" />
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
                      task={t}
                      onComplete={complete}
                      onDelete={deleteTask}
                      onRefresh={refresh}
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
                  style={Action.Style.Destructive}
                  onAction={() => void deleteTask(t)}
                />
                <Action title="Refresh Tasks" onAction={refresh} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
