import { useState, useEffect } from "react";
import TurndownService from "turndown";
import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Icon,
  Image,
  List,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";

// ── Types ─────────────────────────────────────────────────────────────────────

export type Assignee = { id: number; name: string; avatar_url: string | null };
export type Label = { id: number; name: string; color: string | null };
export type Status = {
  id: number;
  name: string;
  icon: string | null;
  color: string | null;
  category: string;
};
export type Task = {
  id: number;
  workspace_id: number;
  list_id: number | null;
  title: string;
  description: string | null;
  priority: string;
  identifier: number;
  due_date: string | null;
  start_date: string | null;
  created_at: string;
  completed_at?: string | null;
  status: Status | null;
  assignees: Assignee[];
  labels?: Label[];
};
export type Workspace = { id: number; name: string; slug: string };
export type TaskList = { id: number; name: string; folder_id?: number | string | null };
export type Folder = { id: number; name: string };
export type Me = { id: number; name: string };
export type ArcaData = {
  me: Me;
  workspaces: Workspace[];
  slugMap: Map<number, string>;
  tasks: Task[];
  failedWorkspaces?: string[];
};

// ── Constants ─────────────────────────────────────────────────────────────────

export const BASE_URL = "https://api.getarca.app/api/v1";

export const DONE_CATEGORIES = new Set(["done", "completed", "cancelled"]);

export const PRIORITY_COLOR: Record<string, Color> = {
  urgent: Color.Red,
  high: Color.SecondaryText,
  medium: Color.SecondaryText,
  low: Color.SecondaryText,
  none: Color.SecondaryText,
};

export const PRIORITY_ICON: Record<string, Icon> = {
  urgent: Icon.FullSignal,
  high: Icon.Signal3,
  medium: Icon.Signal2,
  low: Icon.Signal1,
  none: Icon.Signal0,
};

export const STATUS_CATEGORY_COLOR: Record<string, Color> = {
  pending: Color.SecondaryText,
  in_progress: Color.Orange,
  completed: Color.Green,
  cancelled: Color.Red,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

// Arca resource embeds (ID-only)
const WEB_APP_URL = "https://web.getarca.app";

const ARCA_EMBEDS: Record<string, { idAttr: string; label: string; editorPath: string }> = {
  "document-embed": { idAttr: "data-document-id", label: "Document", editorPath: "/documents/editor" },
  "mindmap-embed": { idAttr: "data-mindmap-id", label: "Mindmap", editorPath: "/mindmaps/editor" },
  "project-embed": { idAttr: "data-project-id", label: "Project", editorPath: "/project-tracking/editor" },
};

function getArcaEmbed(dataType: string | null) {
  return dataType && Object.prototype.hasOwnProperty.call(ARCA_EMBEDS, dataType) ? ARCA_EMBEDS[dataType] : undefined;
}

function renderArcaEmbed(node: Element, dataType: string): string {
  const embed = getArcaEmbed(dataType);
  if (!embed) return "";
  const id = node.getAttribute(embed.idAttr) ?? "";
  if (!id) return "";
  const url = `${WEB_APP_URL}${embed.editorPath}?id=${encodeURIComponent(id)}`;
  return `[${embed.label}](${url})\n\n`;
}

// Mermaid diagram: <div data-type="mermaid" data-code="...">
function renderMermaid(node: Element): string {
  const encoded = node.getAttribute("data-code") ?? "";
  let code = encoded;
  try {
    code = decodeURIComponent(encoded);
  } catch {
    // use raw value as-is
  }
  return `\`\`\`mermaid\n${code}\n\`\`\`\n\n`;
}

const turndown = new TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  // ID-only embeds and Mermaid blocks are empty divs, so the default blank-node
  // rule would drop them before custom rules run. Render them here instead.
  blankReplacement: (_content, node) => {
    if (node.nodeName === "DIV") {
      const dataType = node.getAttribute("data-type");
      if (dataType === "mermaid") return renderMermaid(node);
      if (dataType && getArcaEmbed(dataType)) return renderArcaEmbed(node, dataType);
    }
    return (node as HTMLElement & { isBlock?: boolean }).isBlock ? "\n\n" : "";
  },
});

// Task list items: `- [ ] text` or `- [x] text`
turndown.addRule("taskItem", {
  filter: (node) => node.nodeName === "LI" && (node as Element).getAttribute("data-type") === "taskItem",
  replacement: (_content, node) => {
    const checked = (node as Element).getAttribute("data-checked") === "true";
    // Strip nested list markers that turndown may have inserted, keep only text
    const text = _content.replace(/^\s*[-*]\s+/, "").trim();
    return `- [${checked ? "x" : " "}] ${text}\n`;
  },
});

// Skip the <label> and <input> inside task items (they are UI chrome, not content)
turndown.addRule("taskItemLabel", {
  filter: ["label", "input"],
  replacement: () => "",
});

// Strikethrough: <s> / <del>
turndown.addRule("strikethrough", {
  filter: ["s", "del"],
  replacement: (content) => `~~${content}~~`,
});

// Highlight: <mark>
turndown.addRule("highlight", {
  filter: ["mark"],
  replacement: (content) => `==${content}==`,
});

// Callout: <div data-callout data-callout-type="info|warning|success|error">
turndown.addRule("callout", {
  filter: (node) => node.nodeName === "DIV" && (node as Element).hasAttribute("data-callout"),
  replacement: (content, node) => {
    const typeMap: Record<string, string> = {
      info: "NOTE",
      warning: "WARNING",
      success: "TIP",
      error: "CAUTION",
    };
    const rawType = (node as Element).getAttribute("data-callout-type") ?? "info";
    const marker = typeMap[rawType.toLowerCase()] ?? rawType.toUpperCase();
    const quoted = content
      .trim()
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
    return `> [!${marker}]\n${quoted}\n\n`;
  },
});

// Collapsible: <div data-type="collapsible">
turndown.addRule("collapsible", {
  filter: (node) => node.nodeName === "DIV" && (node as Element).getAttribute("data-type") === "collapsible",
  replacement: (content) => `<details>\n${content.trim()}\n</details>\n\n`,
});

// Link preview card: <a data-type="link-preview-card" data-url="..." data-title="...">
turndown.addRule("linkPreviewCard", {
  filter: (node) => node.nodeName === "A" && (node as Element).getAttribute("data-type") === "link-preview-card",
  replacement: (_, node) => {
    const el = node as Element;
    const url = el.getAttribute("data-url") ?? "";
    const title = el.getAttribute("data-title") ?? url;
    return `[${title}](${url})`;
  },
});

// Task mention chip:
// <span data-type="task-mention" data-task-id="123" data-identifier="42"
//       data-title="Fix the login bug" data-workspace-slug="myapp">
turndown.addRule("taskMention", {
  filter: (node) => node.nodeName === "SPAN" && (node as Element).getAttribute("data-type") === "task-mention",
  replacement: (_, node) => {
    const el = node as Element;
    const identifier = el.getAttribute("data-identifier");
    const slug = el.getAttribute("data-workspace-slug");
    const title = el.getAttribute("data-title");
    if (identifier != null && slug) {
      const ref = `#${slug.toUpperCase()}-${identifier}`;
      return title ? `${title} (${ref})` : ref;
    }
    if (identifier != null) {
      return title ? `${title} (#${identifier})` : `#${identifier}`;
    }
    return el.textContent || "#?";
  },
});

function arcaEmbedRule(dataType: string) {
  turndown.addRule(dataType, {
    filter: (node) => node.nodeName === "DIV" && (node as Element).getAttribute("data-type") === dataType,
    replacement: (_, node) => renderArcaEmbed(node as Element, dataType),
  });
}

for (const dataType of Object.keys(ARCA_EMBEDS)) arcaEmbedRule(dataType);

turndown.addRule("mermaid", {
  filter: (node) => node.nodeName === "DIV" && (node as Element).getAttribute("data-type") === "mermaid",
  replacement: (_, node) => renderMermaid(node as Element),
});

export function htmlToMarkdown(html: string): string {
  return turndown.turndown(html).trim();
}

export async function fetchTaskDescription(taskId: number, apiKey: string): Promise<string | null> {
  const res = await fetch(`${BASE_URL}/tasks/${taskId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.description ?? null;
}

export function taskRef(task: Task, slugMap: Map<number, string>): string {
  const slug = slugMap.get(task.workspace_id);
  return slug ? `${slug.toUpperCase()}-${task.identifier}` : `#${task.identifier}`;
}

export function isDone(task: Task): boolean {
  return DONE_CATEGORIES.has(task.status?.category ?? "");
}

export function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function toLocalDateStr(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return toDateStr(date);
}

export function taskDueDateStr(task: Task): string | null {
  return toLocalDateStr(task.due_date);
}

export function taskStartDateStr(task: Task): string | null {
  return toLocalDateStr(task.start_date);
}

export function taskCompletedDateStr(task: Task): string | null {
  return toLocalDateStr(task.completed_at);
}

/** Primary planning date: the deadline when there is one, otherwise the start date. */
export function taskDateStr(task: Task): string | null {
  return taskDueDateStr(task) ?? taskStartDateStr(task);
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const date = new Date(dateStr + "T00:00:00");
  date.setDate(date.getDate() + days);
  return toDateStr(date);
}

export function getTaskBucket(task: Task, todayStr: string, tomorrowStr: string): string {
  const dueStr = taskDueDateStr(task);
  const startStr = taskStartDateStr(task);

  // Overdue is strictly about a missed deadline, never a past start date.
  if (dueStr && dueStr < todayStr) return "overdue";
  if (dueStr && dueStr === todayStr) return "today";
  // A task that has started and is not due yet is active today.
  if (startStr && startStr <= todayStr && (!dueStr || dueStr > todayStr)) return "today";

  const futureDates = [dueStr, startStr].filter((dateStr): dateStr is string => !!dateStr && dateStr > todayStr).sort();
  if (futureDates.length === 0) return "no_due_date";

  const nextDate = futureDates[0];
  if (nextDate === tomorrowStr) return "tomorrow";
  return nextDate;
}

export function dateValueTimestamp(raw: string | null | undefined, boundary: "start" | "end" = "end"): number | null {
  if (!raw) return null;
  // Date-only due dates run to the end of the day; start dates begin at midnight.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const time = boundary === "start" ? "T00:00:00.000" : "T23:59:59.999";
    const timestamp = new Date(`${raw}${time}`).getTime();
    return Number.isFinite(timestamp) ? timestamp : null;
  }
  const timestamp = new Date(raw).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function taskDueTimestamp(task: Task): number | null {
  return dateValueTimestamp(task.due_date, "end");
}

export function taskStartTimestamp(task: Task): number | null {
  return dateValueTimestamp(task.start_date, "start");
}

export function taskDeadlineTimestamp(task: Task): number | null {
  if (task.due_date) return taskDueTimestamp(task);
  return taskStartTimestamp(task);
}

export function formatBucketDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function bucketLabel(bucket: string): string {
  if (bucket === "overdue") return "Overdue";
  if (bucket === "today") return "Today";
  if (bucket === "tomorrow") return "Tomorrow";
  if (bucket === "no_due_date") return "No Due Date";
  return formatBucketDate(bucket);
}

export async function fetchWorkspaceLists(apiKey: string, workspaceId: number): Promise<TaskList[]> {
  const res = await fetch(`${BASE_URL}/workspaces/${workspaceId}/lists`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Failed to fetch lists (${res.status})`);
  const data = await res.json();
  return Array.isArray(data) ? (data as TaskList[]) : [];
}

export async function fetchWorkspaceFolders(apiKey: string, workspaceId: number): Promise<Folder[]> {
  const res = await fetch(`${BASE_URL}/workspaces/${workspaceId}/folders`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? (data as Folder[]) : [];
}

export async function fetchWorkspaceStatuses(apiKey: string, workspaceId: number): Promise<Status[]> {
  const res = await fetch(`${BASE_URL}/workspaces/${workspaceId}/statuses`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Failed to fetch statuses (${res.status})`);
  const data = await res.json();
  return Array.isArray(data) ? (data as Status[]) : [];
}

export async function fetchWorkspaceLabels(apiKey: string, workspaceId: number): Promise<Label[]> {
  const res = await fetch(`${BASE_URL}/workspaces/${workspaceId}/labels`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Failed to fetch labels (${res.status})`);
  const data = await res.json();
  return Array.isArray(data) ? (data as Label[]) : [];
}

export async function fetchWorkspaces(apiKey: string): Promise<Workspace[]> {
  const res = await fetch(`${BASE_URL}/workspaces`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error("Failed to fetch workspaces");
  const data = await res.json();
  return Array.isArray(data) ? (data as Workspace[]) : [];
}

export async function fetchAssignedTasks(apiKey: string): Promise<ArcaData> {
  const headers = { Authorization: `Bearer ${apiKey}` };

  // 1. Current user
  const meRes = await fetch(`${BASE_URL}/me`, { headers });
  if (!meRes.ok) throw new Error("Failed to fetch current user");
  const me: Me = await meRes.json();

  // 2. All workspaces
  const workspaces = await fetchWorkspaces(apiKey);

  // 3. All assigned tasks across every workspace (all pages)
  const tasks: Task[] = [];
  const failedWorkspaces: string[] = [];
  await Promise.all(
    workspaces.map(async (ws) => {
      const workspaceTasks: Task[] = [];
      try {
        let page = 1;
        while (true) {
          const res = await fetch(`${BASE_URL}/workspaces/${ws.id}/tasks?assignee_id=${me.id}&limit=100&page=${page}`, {
            headers,
          });
          if (!res.ok) throw new Error(`Failed to fetch tasks for ${ws.name} (${res.status})`);
          const data = await res.json();
          const items: Task[] = data.data || [];
          workspaceTasks.push(...items);
          if (page >= (data.total_pages ?? 1)) break;
          page++;
        }
        tasks.push(...workspaceTasks);
      } catch {
        tasks.push(...workspaceTasks);
        failedWorkspaces.push(ws.name);
      }
    }),
  );

  return {
    me,
    workspaces,
    slugMap: new Map(workspaces.map((ws) => [ws.id, ws.slug])),
    tasks,
    failedWorkspaces,
  };
}

export function formatDate(iso: string | null, withTime = false): string {
  if (!iso) return "—";
  const options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };
  if (withTime) {
    options.hour = "2-digit";
    options.minute = "2-digit";
  }
  return new Date(iso).toLocaleDateString(undefined, options);
}

// ── Shared components ─────────────────────────────────────────────────────────

export function TaskDetail({
  task: initialTask,
  slugMap,
  apiKey,
}: {
  task: Task;
  slugMap: Map<number, string>;
  apiKey: string;
}) {
  const [task, setTask] = useState<Task>(initialTask);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetch(`${BASE_URL}/tasks/${initialTask.id}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setTask(data);
      })
      .finally(() => setIsLoading(false));
  }, [initialTask.id]);

  const priority = task.priority || "none";
  const description = task.description ? htmlToMarkdown(task.description) : "_No description_";
  const markdown = `## ${task.title}\n\n${description}`.trim();

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={task.title}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Priority">
            <Detail.Metadata.TagList.Item
              text={priority.charAt(0).toUpperCase() + priority.slice(1)}
              color={PRIORITY_COLOR[priority] ?? Color.SecondaryText}
            />
          </Detail.Metadata.TagList>
          {task.status && (
            <Detail.Metadata.TagList title="Status">
              <Detail.Metadata.TagList.Item
                text={task.status.name}
                color={STATUS_CATEGORY_COLOR[task.status.category] ?? Color.SecondaryText}
              />
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Label title="Start date" text={formatDate(task.start_date)} />
          <Detail.Metadata.Label title="Due date" text={formatDate(task.due_date)} />
          {task.labels && task.labels.length > 0 && (
            <>
              <Detail.Metadata.Separator />
              <Detail.Metadata.TagList title="Labels">
                {task.labels.map((l) => (
                  <Detail.Metadata.TagList.Item key={l.id} text={l.name} color={l.color ?? Color.SecondaryText} />
                ))}
              </Detail.Metadata.TagList>
            </>
          )}
          <Detail.Metadata.Separator />
          {task.assignees.map((a) => (
            <Detail.Metadata.Label
              key={a.id}
              title="Assignee"
              text={a.name}
              icon={
                a.avatar_url
                  ? { source: a.avatar_url, mask: Image.Mask.Circle }
                  : { source: Icon.Person, tintColor: Color.SecondaryText }
              }
            />
          ))}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Identifier" text={taskRef(task, slugMap)} />
          <Detail.Metadata.Label title="Created" text={formatDate(task.created_at)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open in Arca"
            url={`https://web.getarca.app/task?id=${task.id}`}
            icon={Icon.Globe}
          />
          <ActionPanel.Section title="Copy">
            <Action.CopyToClipboard
              title="Copy ID"
              content={taskRef(task, slugMap)}
              shortcut={{ modifiers: ["cmd"], key: "i" }}
            />
            <Action.CopyToClipboard
              title="Copy Title"
              content={task.title}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
            />
            <Action.CopyToClipboard
              title="Copy Description"
              content={task.description ? htmlToMarkdown(task.description) : ""}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
            />
            <Action.CopyToClipboard
              title="Copy as Prompt"
              content={`Start implementation of the following Arca task:\n\nTask ID: ${taskRef(task, slugMap)}\nTask Title: ${task.title}\n\nDescription:\n${task.description ? htmlToMarkdown(task.description) : "N/A"}`}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export function TaskItem({
  task,
  slugMap,
  apiKey,
  showCompleted,
  onToggleCompleted,
}: {
  task: Task;
  slugMap: Map<number, string>;
  apiKey: string;
  showCompleted: boolean;
  onToggleCompleted: () => void;
}) {
  const priority = task.priority || "none";

  const accessories: List.Item.Accessory[] = [];
  if (task.status) {
    accessories.push({
      tag: {
        value: task.status.name,
        color: STATUS_CATEGORY_COLOR[task.status.category] ?? Color.SecondaryText,
      },
    });
  }
  for (const a of task.assignees.slice(0, 3)) {
    accessories.push({
      icon: a.avatar_url
        ? { source: a.avatar_url, mask: Image.Mask.Circle }
        : { source: Icon.Person, tintColor: Color.SecondaryText },
      tooltip: a.name,
    });
  }

  return (
    <List.Item
      title={task.title}
      subtitle={taskRef(task, slugMap)}
      keywords={[taskRef(task, slugMap)]}
      icon={{ source: PRIORITY_ICON[priority], tintColor: PRIORITY_COLOR[priority] ?? Color.SecondaryText }}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action.Push
            title="View Details"
            icon={Icon.Eye}
            target={<TaskDetail task={task} slugMap={slugMap} apiKey={apiKey} />}
          />
          <Action.OpenInBrowser
            title="Open in Arca"
            url={`https://web.getarca.app/task?id=${task.id}`}
            icon={Icon.Globe}
          />
          <ActionPanel.Section title="Copy">
            <Action.CopyToClipboard
              title="Copy ID"
              content={taskRef(task, slugMap)}
              shortcut={{ modifiers: ["cmd"], key: "i" }}
            />
            <Action.CopyToClipboard
              title="Copy Title"
              content={task.title}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
            />
            <Action
              title="Copy Description"
              icon={Icon.Clipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
              onAction={async () => {
                const toast = await showToast({ style: Toast.Style.Animated, title: "Fetching description…" });
                const html = await fetchTaskDescription(task.id, apiKey);
                if (html == null) {
                  toast.style = Toast.Style.Failure;
                  toast.title = "Failed to fetch description";
                  return;
                }
                await Clipboard.copy(html ? htmlToMarkdown(html) : "");
                toast.style = Toast.Style.Success;
                toast.title = "Copied description";
              }}
            />
            <Action
              title="Copy as Prompt"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={async () => {
                const toast = await showToast({ style: Toast.Style.Animated, title: "Fetching description…" });
                const html = await fetchTaskDescription(task.id, apiKey);
                const description = html ? htmlToMarkdown(html) : "N/A";
                await Clipboard.copy(
                  `Start implementation of the following Arca task:\n\nTask ID: ${taskRef(task, slugMap)}\nTask Title: ${task.title}\n\nDescription:\n${description}`,
                );
                toast.style = Toast.Style.Success;
                toast.title = "Copied prompt";
              }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title={showCompleted ? "Hide Completed Tasks" : "Show Completed Tasks"}
              icon={showCompleted ? Icon.EyeDisabled : Icon.Eye}
              shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
              onAction={onToggleCompleted}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
