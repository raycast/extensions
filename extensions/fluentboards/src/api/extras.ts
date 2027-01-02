import { execFile } from "child_process";
import {
  buildQuery,
  fbRequest,
  getAuthHeader,
  getNormalizedUrls,
} from "./client";
import { Label, Task, WPUser } from "./types";

// ========== Labels ==========
export async function addLabelToTask(
  boardId: number,
  taskId: number,
  labelId: number,
) {
  return fbRequest<{ message: string }>(`/projects/${boardId}/labels/task`, {
    method: "POST",
    body: JSON.stringify({ taskId, labelId }),
  });
}

export async function removeLabelFromTask(
  boardId: number,
  taskId: number,
  labelId: number,
) {
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/tasks/${taskId}/labels/${labelId}`,
    { method: "DELETE" },
  );
}

export interface LabelColorInput {
  label?: string;
  colorPreset?: string;
  bgColor?: string;
  textColor?: string;
}

export async function createBoardLabel(
  boardId: number,
  input: LabelColorInput,
) {
  const body: Record<string, string> = {
    label: input.label ?? "",
  };
  if (input.colorPreset) {
    body.color_preset = input.colorPreset;
  } else {
    body.bg_color = input.bgColor || "#4bce97";
    body.color = input.textColor || "#ffffff";
  }
  return fbRequest<{ message: string; label?: Label }>(
    `/projects/${boardId}/labels`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export async function updateBoardLabel(
  boardId: number,
  labelId: number,
  input: LabelColorInput,
) {
  const body: Record<string, string> = {};
  if (input.label !== undefined) {
    body.label = input.label;
  }
  if (input.colorPreset) {
    body.color_preset = input.colorPreset;
  } else if (input.bgColor) {
    body.color_preset = "";
    body.bg_color = input.bgColor;
    body.color = input.textColor || "#ffffff";
  }
  return fbRequest<{ message: string; label?: Label }>(
    `/projects/${boardId}/labels/${labelId}`,
    {
      method: "PUT",
      body: JSON.stringify(body),
    },
  );
}

export async function deleteBoardLabel(boardId: number, labelId: number) {
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/labels/${labelId}`,
    { method: "DELETE" },
  );
}

// ========== Members ==========
export async function listBoardMembers(boardId: number): Promise<WPUser[]> {
  const res = await fbRequest<{ users?: WPUser[]; global_admins?: WPUser[] }>(
    `/projects/${boardId}/users`,
  );
  const all = [...(res.users ?? []), ...(res.global_admins ?? [])];
  const seen = new Set<number>();
  return all.filter((u) => (seen.has(u.ID) ? false : (seen.add(u.ID), true)));
}

export interface SelectableUser {
  id: number;
  name: string;
  email?: string;
}

export async function listSelectableUsers(
  boardId: number,
  search = "",
): Promise<SelectableUser[]> {
  const res = await fbRequest<{
    options?: {
      id: number | string;
      name?: string;
      title?: string;
      email?: string;
    }[];
  }>(
    `/ajax-options${buildQuery({
      option_key: "users",
      board_id: boardId,
      search: search.trim() || undefined,
    })}`,
  );
  return (res.options ?? []).map((o) => ({
    id: Number(o.id),
    name: o.name || o.title || `User #${o.id}`,
    email: o.email,
  }));
}

export async function addBoardMember(
  boardId: number,
  memberId: number,
  isViewerOnly = false,
) {
  return fbRequest<{ message: string }>(`/projects/${boardId}/add-members`, {
    method: "POST",
    body: JSON.stringify({
      memberId,
      ...(isViewerOnly ? { isViewerOnly: "yes" } : {}),
    }),
  });
}

// ========== Notifications ==========
export interface FBNotification {
  id: number;
  task_id?: string | number;
  action: string;
  description: string;
  created_at: string;
  read: boolean;
  activitist?: WPUser;
  task?: {
    id: number;
    board_id: string | number;
    title: string;
    stage?: { id: number; title: string };
    board?: { id: number; title: string };
  };
}

export async function listNotifications(
  page = 1,
  perPage = 50,
): Promise<FBNotification[]> {
  const res = await fbRequest<{ data?: FBNotification[] }>(
    `/notifications${buildQuery({ page, per_page: perPage })}`,
  );
  return res.data ?? [];
}

export async function getUnreadNotificationCount(): Promise<number> {
  const res = await fbRequest<{ total_unread?: number }>(
    `/notifications/unread-count`,
  );
  return Number(res.total_unread ?? 0);
}

export async function markNotificationRead(notificationId?: number) {
  return fbRequest<{ message: string }>(`/notifications/read`, {
    method: "PUT",
    body: JSON.stringify(
      notificationId ? { notification_id: notificationId } : {},
    ),
  });
}

// ========== Attachments (Pro) ==========
export interface Attachment {
  id: number;
  title: string;
  attachment_type: string;
  full_url: string;
  secure_url?: string;
  file_size?: string | null;
  created_at?: string;
}

export async function listAttachments(
  boardId: number,
  taskId: number,
): Promise<Attachment[]> {
  const res = await fbRequest<{ attachments?: Attachment[] }>(
    `/projects/${boardId}/tasks/${taskId}/attachment`,
  );
  return res.attachments ?? [];
}

export async function addUrlAttachment(
  taskId: number,
  url: string,
  title?: string,
) {
  return fbRequest<{ message: string }>(`/tasks/${taskId}/add-attachment`, {
    method: "POST",
    body: JSON.stringify({ url, ...(title ? { title } : {}) }),
  });
}

export async function deleteAttachment(taskId: number, attachmentId: number) {
  return fbRequest<{ message: string }>(
    `/tasks/${taskId}/attachment-delete/${attachmentId}`,
    { method: "DELETE" },
  );
}

/**
 * Multipart upload via the system curl. Works in both Raycast and Tinycast
 * (Tinycast's JavaScriptCore runtime has no reliable multipart FormData).
 */
export function uploadAttachmentFiles(
  boardId: number,
  taskId: number,
  filePaths: string[],
): Promise<{ message?: string }> {
  const { siteUrl } = getNormalizedUrls();
  const url = `${siteUrl}/wp-json/fluent-boards/v2/projects/${boardId}/tasks/${taskId}/add-task-attachment-file`;
  const args = [
    "-sS",
    "-X",
    "POST",
    "-H",
    `Authorization: ${getAuthHeader()}`,
    "-w",
    "\n%{http_code}",
    ...filePaths.flatMap((p) => ["-F", `file[]=@${p}`]),
    url,
  ];
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/curl", args, { timeout: 120000 }, (err, stdout) => {
      if (err) return reject(err);
      const text = String(stdout);
      const idx = text.lastIndexOf("\n");
      const body = text.slice(0, idx);
      const status = Number(text.slice(idx + 1));
      let data: { message?: string } = {};
      try {
        data = body ? JSON.parse(body) : {};
      } catch {
        // ignore
      }
      if (status >= 200 && status < 300) resolve(data);
      else reject(new Error(data.message ?? `Upload failed (HTTP ${status})`));
    });
  });
}

// ========== Templates (Pro) ==========
export async function listTemplateTasks(): Promise<Task[]> {
  const res = await fbRequest<Task[] | { tasks?: Task[] }>(
    `/projects/get-template-tasks`,
  );
  return Array.isArray(res) ? res : (res.tasks ?? []);
}

export interface CreateFromTemplatePayload {
  title: string;
  board_id: number;
  stage_id: number;
  assignee: boolean;
  subtask: boolean;
  label: boolean;
  attachment: boolean;
  custom_field?: boolean;
}

export async function createTaskFromTemplate(
  templateBoardId: number,
  templateTaskId: number,
  p: CreateFromTemplatePayload,
) {
  const flag = (b?: boolean) => (b ? "true" : "false");
  return fbRequest<{ message: string; task?: Task }>(
    `/projects/${p.board_id}/tasks/${templateTaskId}/task-create-from-template`,
    {
      method: "POST",
      body: JSON.stringify({
        title: p.title,
        board_id: p.board_id,
        stage_id: p.stage_id,
        assignee: flag(p.assignee),
        subtask: flag(p.subtask),
        label: flag(p.label),
        attachment: flag(p.attachment),
        custom_field: flag(p.custom_field),
        template_board_id: templateBoardId,
      }),
    },
  );
}
