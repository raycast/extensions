import { execFile } from "child_process";
import { tr } from "../utils/i18n";
import { fbRequest, getAuthHeader, getNormalizedUrls } from "./client";
import { setTaskProperty } from "./tasks";
import {
  Comment,
  CustomField,
  CustomFieldValue,
  SubtaskGroup,
  Task,
} from "./types";

// ========== Subtasks (Pro) ==========
export async function listSubtaskGroups(
  boardId: number,
  taskId: number,
): Promise<SubtaskGroup[]> {
  const res = await fbRequest<{
    subtaskGroups?: SubtaskGroup[];
    subtasks?: Task[];
  }>(`/projects/${boardId}/tasks/${taskId}/subtasks`);

  if (Array.isArray(res.subtaskGroups)) {
    return res.subtaskGroups.map((g) => ({
      id: Number(g.id),
      task_id: Number(g.task_id ?? taskId),
      value: g.value || tr("Subtasks", "子任务"),
      subtasks: Array.isArray(g.subtasks) ? g.subtasks : [],
    }));
  }
  return [];
}

export async function listSubtasks(
  boardId: number,
  taskId: number,
): Promise<Task[]> {
  const groups = await listSubtaskGroups(boardId, taskId);
  return groups.flatMap((g) => g.subtasks);
}

export interface CreateSubtaskPayload {
  title: string;
  group_id?: number;
  description?: string;
  due_at?: string | null;
  reminder_type?: string | null;
  remind_at?: string | null;
  assignees?: number[];
  add_to_top?: boolean;
}

export async function createSubtask(
  boardId: number,
  taskId: number,
  titleOrPayload: string | CreateSubtaskPayload,
  groupId?: number,
): Promise<{ message: string; subtask?: Task }> {
  const payload: CreateSubtaskPayload =
    typeof titleOrPayload === "string"
      ? { title: titleOrPayload, group_id: groupId }
      : titleOrPayload;

  const assignees = payload.assignees ?? [];
  const res = await fbRequest<{ message: string; subtask?: Task }>(
    `/projects/${boardId}/tasks/${taskId}/subtasks`,
    {
      method: "POST",
      body: JSON.stringify({
        title: payload.title,
        ...(payload.group_id ? { group_id: payload.group_id } : {}),
        ...(payload.description ? { description: payload.description } : {}),
        ...(payload.due_at !== undefined ? { due_at: payload.due_at } : {}),
        ...(payload.reminder_type
          ? { reminder_type: payload.reminder_type }
          : {}),
        ...(payload.remind_at ? { remind_at: payload.remind_at } : {}),
        ...(assignees.length > 0 ? { assignees: [assignees[0]] } : {}),
        ...(payload.add_to_top ? { add_to_top: true } : {}),
      }),
    },
  );

  // API only uses the first assignee on create; attach any extra assignees via PUT
  if (res.subtask?.id && assignees.length > 1) {
    await setTaskProperty(
      boardId,
      res.subtask.id,
      "assignees",
      assignees.slice(1),
    );
  }
  return res;
}

export async function createSubtaskGroup(
  boardId: number,
  taskId: number,
  title: string,
): Promise<{
  message: string;
  subtaskGroup?: { id: number; task_id: number; value: string };
}> {
  return fbRequest(`/projects/${boardId}/tasks/${taskId}/subtask-group`, {
    method: "POST",
    body: JSON.stringify({ title }),
  });
}

export async function renameSubtaskGroup(
  boardId: number,
  taskId: number,
  groupId: number,
  title: string,
): Promise<{ message: string }> {
  return fbRequest(`/projects/${boardId}/tasks/${taskId}/subtask-group`, {
    method: "PUT",
    body: JSON.stringify({ group_id: groupId, title }),
  });
}

export async function deleteSubtaskGroup(
  boardId: number,
  taskId: number,
  groupId: number,
): Promise<{ message: string }> {
  return fbRequest(`/projects/${boardId}/tasks/${taskId}/subtask-group`, {
    method: "DELETE",
    body: JSON.stringify({ group_id: groupId }),
  });
}

export async function deleteSubtask(
  boardId: number,
  subtaskId: number,
): Promise<{ message: string }> {
  return fbRequest(`/projects/${boardId}/tasks/${subtaskId}/delete-subtask`, {
    method: "DELETE",
  });
}

export async function moveSubtaskToGroup(
  boardId: number,
  parentTaskId: number,
  subtaskId: number,
  groupId: number,
): Promise<{ message: string }> {
  return fbRequest(`/projects/${boardId}/tasks/${parentTaskId}/move-subtask`, {
    method: "POST",
    body: JSON.stringify({ group_id: groupId, subtask_id: subtaskId }),
  });
}

export async function cloneSubtask(
  boardId: number,
  subtaskId: number,
): Promise<{ message: string; subtask?: Task }> {
  return fbRequest(`/projects/${boardId}/tasks/${subtaskId}/clone-subtask`, {
    method: "POST",
  });
}

// ========== Comments & Activities ==========
export interface CommentImage {
  id: number;
  title?: string;
  full_url?: string;
  public_url?: string;
  secure_url?: string;
  file_size?: string;
}

export interface FeedItem {
  id: number;
  kind: "comment" | "activity";
  title: string;
  subtitle?: string;
  created_at?: string;
  user?: { display_name?: string };
  images?: CommentImage[];
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, "").trim();
}

export async function listTaskCommentsAndActivities(
  boardId: number,
  taskId: number,
  page = 1,
): Promise<{ comments: FeedItem[]; activities: FeedItem[] }> {
  const res = await fbRequest<{
    comments_and_activities?: { data?: Record<string, unknown>[] };
  }>(
    `/projects/${boardId}/tasks/${taskId}/comments-and-activities?page=${page}&per_page=30&feed_type=all`,
  );

  const rows = res.comments_and_activities?.data ?? [];
  const comments: FeedItem[] = [];
  const activities: FeedItem[] = [];

  for (const row of rows) {
    const user = row.user as { display_name?: string } | undefined;
    const createdAt =
      typeof row.created_at === "string" ? row.created_at : undefined;

    if (row.object_type === "task_activity") {
      const action = String(row.action ?? "");
      const column = row.column ? String(row.column) : "";
      const newVal = row.new_value ? ` -> ${String(row.new_value)}` : "";
      activities.push({
        id: Number(row.id),
        kind: "activity",
        title: `${user?.display_name ?? "Someone"} ${action} ${column}`.trim(),
        subtitle: (row.description ? String(row.description) : "") + newVal,
        created_at: createdAt,
        user,
      });
    } else {
      const settings = row.settings as { raw_description?: string } | undefined;
      const raw = settings?.raw_description;
      const desc =
        typeof row.description === "string" ? stripHtml(row.description) : "";
      const images = Array.isArray(row.images)
        ? (row.images as CommentImage[])
        : [];
      comments.push({
        id: Number(row.id),
        kind: "comment",
        title:
          raw ||
          desc ||
          (images.length > 0
            ? tr(`[${images.length} image(s)]`, `[图片 × ${images.length}]`)
            : "(Comment)"),
        subtitle: user?.display_name ?? "User",
        created_at: createdAt,
        user,
        images,
      });
    }
  }

  return { comments, activities };
}

export function uploadCommentImage(
  boardId: number,
  taskId: number,
  filePath: string,
): Promise<CommentImage> {
  const { siteUrl } = getNormalizedUrls();
  const url = `${siteUrl}/wp-json/fluent-boards/v2/projects/${boardId}/tasks/${taskId}/comment-image-upload`;
  const args = [
    "-sS",
    "-X",
    "POST",
    "-H",
    `Authorization: ${getAuthHeader()}`,
    "-w",
    "\n%{http_code}",
    "-F",
    `file=@${filePath}`,
    url,
  ];
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/curl", args, { timeout: 120000 }, (err, stdout) => {
      if (err) return reject(err);
      const text = String(stdout ?? "");
      const idx = text.lastIndexOf("\n");
      const body = text.slice(0, idx);
      const status = Number(text.slice(idx + 1));
      let data: { message?: string; imageAttachment?: CommentImage } = {};
      try {
        data = body ? JSON.parse(body) : {};
      } catch {
        // ignore
      }
      if (status >= 200 && status < 300 && data.imageAttachment?.id) {
        resolve(data.imageAttachment);
      } else {
        reject(
          new Error(
            data.message ??
              tr(
                `Failed to upload comment image (HTTP ${status})`,
                `上传评论图片失败 (HTTP ${status})`,
              ),
          ),
        );
      }
    });
  });
}

export async function createTaskComment(
  boardId: number,
  taskId: number,
  comment: string,
  imageIds: number[] = [],
): Promise<{ message: string; comment: Comment }> {
  return fbRequest<{ message: string; comment: Comment }>(
    `/projects/${boardId}/tasks/${taskId}/comments`,
    {
      method: "POST",
      body: JSON.stringify({
        comment,
        comment_type: "comment",
        ...(imageIds.length > 0 ? { images: imageIds } : {}),
        mentionData: [],
      }),
    },
  );
}

export async function deleteTaskComment(
  boardId: number,
  commentId: number,
): Promise<{ message: string }> {
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/tasks/comments/${commentId}`,
    { method: "DELETE" },
  );
}

// ========== Custom Fields (Pro) ==========
export async function listBoardCustomFields(
  boardId: number,
): Promise<CustomField[]> {
  const res = await fbRequest<{ customFields?: CustomField[] }>(
    `/projects/${boardId}/custom-fields`,
  );
  return res.customFields ?? [];
}

export async function getTaskCustomFieldValues(
  boardId: number,
  taskId: number,
): Promise<CustomFieldValue[]> {
  const res = await fbRequest<{
    customFieldValues?: CustomFieldValue[];
    custom_fields?: CustomFieldValue[];
    values?: CustomFieldValue[];
    data?: CustomFieldValue[];
  }>(`/projects/${boardId}/tasks/${taskId}/custom-fields`);
  return (
    res.customFieldValues ?? res.custom_fields ?? res.values ?? res.data ?? []
  );
}

export async function saveTaskCustomFieldValue(
  boardId: number,
  taskId: number,
  customFieldId: number,
  value: string,
): Promise<{ message: string }> {
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/tasks/${taskId}/custom-fields`,
    {
      method: "POST",
      body: JSON.stringify({
        custom_field_id: customFieldId,
        value,
      }),
    },
  );
}
