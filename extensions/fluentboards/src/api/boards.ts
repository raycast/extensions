import { fbRequest } from "./client";
import { Activity, Board, Label, Paginated, Stage } from "./types";

interface ListBoardsResponse {
  boards: Paginated<Board> | Board[];
}

export async function listBoards(page = 1, perPage = 50): Promise<Board[]> {
  const res = await fbRequest<ListBoardsResponse>(
    `/projects?page=${page}&per_page=${perPage}`,
  );
  if (Array.isArray(res.boards)) {
    return res.boards;
  }
  return res.boards?.data ?? [];
}

export interface SingleBoardResponse {
  board: Board;
  stages?: Stage[];
  labels?: Label[];
}

export async function getBoard(boardId: number): Promise<SingleBoardResponse> {
  return fbRequest<SingleBoardResponse>(`/projects/${boardId}`);
}

export async function createBoard(payload: {
  title: string;
  description?: string;
  type?: "to-do" | "roadmap";
}): Promise<{ message: string; board: Board }> {
  return fbRequest<{ message: string; board: Board }>("/projects", {
    method: "POST",
    body: JSON.stringify({
      board: {
        title: payload.title,
        description: payload.description ?? "",
        type: payload.type ?? "to-do",
      },
    }),
  });
}

export async function updateBoard(
  boardId: number,
  payload: { title: string; description?: string },
): Promise<{ message: string; board: Board; stages?: Stage[] }> {
  return fbRequest<{ message: string; board: Board; stages?: Stage[] }>(
    `/projects/${boardId}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteBoard(
  boardId: number,
): Promise<{ message: string }> {
  return fbRequest<{ message: string }>(`/projects/${boardId}`, {
    method: "DELETE",
  });
}

export async function createStage(
  boardId: number,
  payload: { title: string; position?: number; status?: "open" | "closed" },
): Promise<{ message: string; updatedStages: Stage[] }> {
  return fbRequest<{ message: string; updatedStages: Stage[] }>(
    `/projects/${boardId}/stage-create`,
    {
      method: "POST",
      body: JSON.stringify({
        title: payload.title,
        position: payload.position ?? 1,
        status: payload.status ?? "open",
      }),
    },
  );
}

export async function updateStage(
  boardId: number,
  stageId: number,
  payload: { title: string; default_task_status?: "open" | "closed" },
): Promise<{ message: string }> {
  return fbRequest<{ message: string }>(
    `/projects/${boardId}/update-stage/${stageId}`,
    {
      method: "PUT",
      body: JSON.stringify({
        title: payload.title,
        settings: payload.default_task_status
          ? { default_task_status: payload.default_task_status }
          : undefined,
      }),
    },
  );
}

export async function archiveStage(
  boardId: number,
  stageId: number,
): Promise<{ message: string; updatedStage: Stage }> {
  return fbRequest<{ message: string; updatedStage: Stage }>(
    `/projects/${boardId}/archive-stage/${stageId}`,
    { method: "PUT" },
  );
}

export async function getBoardLabels(boardId: number): Promise<Label[]> {
  const res = await fbRequest<{ labels: Label[] }>(
    `/projects/${boardId}/labels`,
  );
  return res.labels ?? [];
}

export async function getBoardActivities(
  boardId: number,
  page = 1,
): Promise<Activity[]> {
  const res = await fbRequest<{ activities: Paginated<Activity> }>(
    `/projects/${boardId}/activities?per_page=30&page=${page}`,
  );
  return res.activities?.data ?? [];
}
