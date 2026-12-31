import type { OpenTodoClient } from "../api/client";
import type {
  Label,
  Project,
  Task,
  TaskCreateInput,
  Workspace,
} from "../api/types";
import { getLocalNowHHMM, getLocalToday } from "./dates";
import { safeText } from "./e2ee";
import { getWriteWorkspaceId } from "./workspaces";

export interface QuickAddOptions {
  line: string;
  description?: string;
  workspace?: Workspace;
  workspaceProjects?: Project[];
  workspaceLabels?: Label[];
  dayPartsEnabled?: boolean;
  defaultReminder?: boolean;
}

export interface QuickAddResult {
  task: Task;
  createdLabels: string[];
  createdReminders: number;
  loggedMinutes?: number;
  attachedLinks: number;
}

/**
 * Full OpenTodo Quick Add pipeline matching `docs/quick-add.md` & `docs/api.md`:
 *  1. Calls `POST /api/v1/quick-add/parse` with client's local today & now.
 *  2. Resolves & creates missing labels strictly inside the active workspace.
 *  3. Places the task into the parsed project (or active workspace Inbox), honoring `reuse: true` on reusable lists.
 *  4. Creates any parsed reminders, logs `spent_minutes`, and attaches inline links.
 */
export async function executeQuickAdd(
  client: OpenTodoClient,
  opts: QuickAddOptions,
): Promise<QuickAddResult> {
  const today = getLocalToday();
  const now = getLocalNowHHMM();

  const parsed = await client.parseQuickAdd({
    line: opts.line,
    today,
    now,
    day_parts: opts.dayPartsEnabled,
  });

  const writeWsId = getWriteWorkspaceId(opts.workspace, {
    isScopedToken: client.isWorkspaceScopedToken,
  });

  // 1. Validate target project belongs to the selected workspace before creating labels or tasks
  const targetProjectId = parsed.fields.project_id ?? null;
  const targetProject = targetProjectId
    ? opts.workspaceProjects?.find((p) => p.id === targetProjectId)
    : undefined;
  if (targetProjectId && opts.workspaceProjects && !targetProject) {
    throw new Error(
      `Parsed project is not in workspace "${safeText(opts.workspace?.name, "selected")}". Switch workspaces or specify a project in this workspace.`,
    );
  }

  // 2. Resolve labels, creating missing ones inside the active workspace
  const labelIds: string[] = [];
  const createdLabels: string[] = [];
  const existingByName = new Map(
    (opts.workspaceLabels ?? []).map((l) => [l.name.toLowerCase(), l.id]),
  );

  for (const parsedLabel of parsed.fields.labels ?? []) {
    // Prefer a label in the active workspace if one matches by name
    const wsMatch = existingByName.get(parsedLabel.name.toLowerCase());
    if (wsMatch) {
      labelIds.push(wsMatch);
    } else if (parsedLabel.id && !opts.workspace) {
      labelIds.push(parsedLabel.id);
    } else {
      const created = await client.createLabel({
        name: parsedLabel.name,
        ...(writeWsId ? { workspace_id: writeWsId } : {}),
      });
      labelIds.push(created.id);
      createdLabels.push(created.name);
      existingByName.set(created.name.toLowerCase(), created.id);
    }
  }

  const createPayload: TaskCreateInput = {
    title: parsed.title.trim() || opts.line.trim(),
  };

  if (opts.description?.trim())
    createPayload.description = opts.description.trim();
  if (targetProjectId) {
    createPayload.project_id = targetProjectId;
  } else if (writeWsId) {
    createPayload.workspace_id = writeWsId;
  }
  if (parsed.fields.priority) createPayload.priority = parsed.fields.priority;
  if (parsed.fields.due) createPayload.due = parsed.fields.due;
  if (parsed.fields.deadline) createPayload.deadline = parsed.fields.deadline;
  if (parsed.fields.start) createPayload.start = parsed.fields.start;
  if (parsed.fields.start_time)
    createPayload.start_time = parsed.fields.start_time;
  if (parsed.fields.evening) {
    createPayload.evening = true;
  } else if (parsed.fields.day_part) {
    createPayload.day_part = parsed.fields.day_part;
  }
  if (parsed.fields.energy) createPayload.energy = parsed.fields.energy;
  if (parsed.fields.sector) createPayload.sector = parsed.fields.sector;
  if (parsed.fields.estimate_minutes)
    createPayload.estimate_minutes = parsed.fields.estimate_minutes;
  if (parsed.fields.recurrence)
    createPayload.recurrence = parsed.fields.recurrence;
  if (labelIds.length > 0) createPayload.labels = labelIds;
  if (parsed.origin) createPayload.origin = parsed.origin;
  if (targetProject?.reusable) createPayload.reuse = true;

  const task = await client.createTask(createPayload, {
    defaultReminder: opts.defaultReminder ?? true,
  });

  // 3. Create parsed reminders (best-effort)
  let createdReminders = 0;
  for (const r of parsed.fields.reminders ?? []) {
    try {
      if (r.kind === "absolute" && r.date) {
        const dt = new Date(`${r.date}T${r.time ?? "09:00"}:00`);
        if (!Number.isNaN(dt.getTime())) {
          await client.createReminder({
            task_id: task.id,
            kind: "absolute",
            fire_at: dt.getTime(),
          });
          createdReminders++;
        }
      } else if (r.offset_minutes !== undefined) {
        await client.createReminder({
          task_id: task.id,
          kind: r.kind,
          offset_minutes: r.offset_minutes,
        });
        createdReminders++;
      }
    } catch {
      // Non-fatal: task was already created
    }
  }

  // 4. Log parsed spent_minutes (e.g. `30m/2h` syntax)
  let loggedMinutes: number | undefined;
  if (parsed.fields.spent_minutes && parsed.fields.spent_minutes > 0) {
    try {
      const endedAt = Date.now();
      const startedAt = endedAt - parsed.fields.spent_minutes * 60_000;
      await client.logTimeEntry({ taskId: task.id, startedAt, endedAt });
      loggedMinutes = parsed.fields.spent_minutes;
    } catch {
      // Non-fatal
    }
  }

  // 5. Attach parsed inline links
  let attachedLinks = 0;
  for (const linkUrl of parsed.fields.links ?? []) {
    try {
      await client.attachTaskLink(task.id, linkUrl);
      attachedLinks++;
    } catch {
      // Non-fatal
    }
  }

  return {
    task,
    createdLabels,
    createdReminders,
    loggedMinutes,
    attachedLinks,
  };
}
