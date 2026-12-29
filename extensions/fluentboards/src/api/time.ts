import { fbRequest } from "./client";
import { WPUser } from "./types";

export interface TimeTrack {
  id: number;
  task_id: number;
  board_id: number;
  user_id: number;
  started_at?: string;
  completed_at?: string;
  status?: string;
  working_minutes: number;
  billable_minutes: number;
  is_manual?: number;
  message?: string | null;
  created_at?: string;
  user?: WPUser;
}

export interface TaskTimeTracks {
  tracks: TimeTrack[];
  estimated_minutes: number;
}

export async function listTimeTracks(
  boardId: number,
  taskId: number,
): Promise<TaskTimeTracks> {
  const res = await fbRequest<Partial<TaskTimeTracks>>(
    `/projects/${boardId}/tasks/${taskId}/time-tracks`,
  );
  return {
    tracks: res.tracks ?? [],
    estimated_minutes: Number(res.estimated_minutes ?? 0),
  };
}

export interface LogTimePayload {
  billable_minutes: number;
  message?: string;
  completed_at?: string;
}

export async function logTime(
  boardId: number,
  taskId: number,
  payload: LogTimePayload,
): Promise<{ message: string; track?: TimeTrack }> {
  return fbRequest(`/projects/${boardId}/tasks/${taskId}/time-tracks`, {
    method: "POST",
    body: JSON.stringify({
      ...payload,
      billable_minutes: Math.max(1, Math.round(payload.billable_minutes)),
    }),
  });
}

export async function updateTimeTrack(
  boardId: number,
  taskId: number,
  trackId: number,
  payload: LogTimePayload,
): Promise<{ message: string }> {
  return fbRequest(
    `/projects/${boardId}/tasks/${taskId}/time-tracks/commit/${trackId}`,
    {
      method: "PUT",
      body: JSON.stringify({
        ...payload,
        billable_minutes: Math.max(1, Math.round(payload.billable_minutes)),
      }),
    },
  );
}

export async function deleteTimeTrack(
  boardId: number,
  taskId: number,
  trackId: number,
): Promise<{ message: string }> {
  return fbRequest(
    `/projects/${boardId}/tasks/${taskId}/time-tracks/${trackId}`,
    { method: "DELETE" },
  );
}

export async function setEstimatedTime(
  boardId: number,
  taskId: number,
  estimatedMinutes: number,
): Promise<{ message: string }> {
  return fbRequest(
    `/projects/${boardId}/tasks/${taskId}/time-tracks/estimated-time`,
    {
      method: "POST",
      body: JSON.stringify({
        estimated_minutes: Math.max(0, estimatedMinutes),
      }),
    },
  );
}
