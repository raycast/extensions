import { api, type ApiOptions } from "./client";
import type {
  BacklogForecast,
  CompletionType,
  ForecastQuery,
  GameStatus,
  IgdbGameSummary,
  LibraryItem,
  LibraryList,
  LogSessionInput,
  LogSessionResult,
  StartTimerResult,
  SteamGameSync,
  StopTimerResult,
  TimerState,
} from "./types";

type Options = Pick<ApiOptions, "interactive">;

export const getTimer = (options?: Options) => api<TimerState>("/timer", options);

export const startTimer = (gameId: number, replaceActive = false) =>
  api<StartTimerResult>("/timer/start", { method: "POST", body: { gameId, replaceActive } });

export const stopTimer = () => api<StopTimerResult>("/timer/stop", { method: "POST", body: {} });

export const listLibrary = (status?: GameStatus) => api<LibraryList>(status ? `/library?status=${status}` : "/library");

export const setStatus = (gameId: number, status: GameStatus) =>
  api<{ item: LibraryItem }>(`/library/${gameId}`, { method: "PATCH", body: { status } });

/** Registra uma sessão à mão (o mesmo que o modal "Registrar sessão" do site). */
export const logSession = (input: LogSessionInput) =>
  api<LogSessionResult>("/sessions", { method: "POST", body: input });

/** Registra a conclusão (hoje) e move o jogo para Zerados. */
export const markCompleted = (gameId: number, type: CompletionType) =>
  api<unknown>(`/library/${gameId}/completions`, {
    method: "POST",
    body: { type, moveToFinished: true },
  });

export function getForecast({ statuses, goal, exclude }: ForecastQuery = {}) {
  const query = new URLSearchParams();
  if (statuses?.length) query.set("statuses", statuses.join(","));
  if (goal) query.set("goal", goal);
  if (exclude?.length) query.set("exclude", exclude.join(","));
  const qs = query.toString();
  return api<BacklogForecast>(`/stats/forecast${qs ? `?${qs}` : ""}`);
}

export const searchIgdb = (q: string) =>
  api<{ results: IgdbGameSummary[] }>(`/igdb/search?${new URLSearchParams({ q, limit: "20" })}`);

/** Adiciona à biblioteca; se já estiver lá, 409 `conflict` com o status atual na mensagem. */
export const addToLibrary = (igdbId: number, status: GameStatus) =>
  api<{ item: LibraryItem }>("/library", { method: "POST", body: { igdbId, status } });

/** Horas e conquistas do jogo na conta Steam; o tempo novo vira sessões. */
export const syncSteamGame = (gameId: number) =>
  api<{ sync: SteamGameSync; item: LibraryItem }>(`/library/${gameId}/steam/sync`, { method: "POST" });
