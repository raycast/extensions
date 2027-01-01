// Recorte do contrato da API do Zerômetro, só com o que a extensão usa. A fonte de verdade fica em
// src/shared (timer.ts, sessions.ts, library.ts, domain.ts): a extensão não importa de lá para
// continuar autossuficiente (o `ray build` e a Raycast Store esperam isso).

export type GameStatus =
  "playing" | "endless" | "finished" | "backlog" | "wishlist" | "paused" | "dropped" | "archived";

export const gameStatusLabels: Record<GameStatus, string> = {
  playing: "Playing",
  endless: "Endless",
  finished: "Finished",
  backlog: "Backlog",
  wishlist: "Wishlist",
  paused: "Paused",
  dropped: "Dropped",
  archived: "Archived",
};

export interface ActiveSession {
  id: number;
  gameId: number;
  igdbId: number;
  gameName: string;
  coverImageId: string | null;
  /** ISO UTC. */
  startedAt: string;
  note: string | null;
}

export interface TimerState {
  active: ActiveSession | null;
  /** Hora do servidor (ISO), para corrigir a diferença de relógio. */
  now: string;
}

interface StreakChange {
  before: number;
  current: number;
}

export type StopTimerResult =
  | { discarded: true; gameName: string }
  | {
      discarded: false;
      session: { gameName: string; minutes: number };
      dayTotalMinutes: number;
      gameTotalMinutes: number;
      statusChangedTo: GameStatus | null;
      streak: StreakChange;
      alreadySaved?: boolean;
    };

export interface StartTimerResult {
  active: ActiveSession | null;
  alreadyRunning: boolean;
  stopped: StopTimerResult | null;
  statusChangedTo: GameStatus | null;
  alreadySaved?: boolean;
}

export type CompletionType = "main" | "extras" | "full";

export const completionTypeLabels: Record<CompletionType, string> = {
  main: "Main Story",
  extras: "Main + Extras",
  full: "100%",
};

export type ProgressGoal = "achievements" | CompletionType | "hours" | "none";

export const progressGoalLabels: Record<ProgressGoal, string> = {
  achievements: "Achievements",
  ...completionTypeLabels,
  hours: "Hours",
  none: "No Bar",
};

// Sessão registrada à mão (POST /api/sessions; contrato em src/shared/sessions.ts).

export interface LogSessionInput {
  gameId: number;
  minutes: number;
  /** YYYY-MM-DD, no fuso do usuário. */
  playedOn: string;
  note?: string;
  platform?: string;
  /** UUID do aparelho: reenviar o mesmo id não duplica a sessão. */
  clientId: string;
}

export interface LogSessionResult {
  session: { gameId: number; minutes: number; playedOn: string; platform: string | null };
  dayTotalMinutes: number;
  gameTotalMinutes: number;
  statusChangedTo: GameStatus | null;
  streak: { before: number; current: number };
  alreadySaved?: boolean;
}

export interface LibraryItem {
  gameId: number;
  igdbId: number;
  name: string;
  coverImageId: string | null;
  status: GameStatus;
  /** Plataformas do jogo (do IGDB): as opções de "Onde jogou". */
  platforms: string[];
  /** O status, ou "postgame" quando está jogando um jogo já zerado. */
  displayState: GameStatus | "postgame";
  platformPlayed: string | null;
  /** Está na Steam pelo IGDB (null: ainda não se sabe). */
  onSteam: boolean | null;
  releaseYear: number | null;
  genres: string[];
  /** Em segundos, do IGDB. */
  timeToBeat: { mainSec: number | null; extraSec: number | null; completeSec: number | null } | null;
  completion: { best: CompletionType; count: number; lastCompletedOn: string | null } | null;
  objectives: { total: number; unlocked: number } | null;
  achievements: { total: number; unlocked: number } | null;
  rating: number | null;
  minutesPlayed: number;
  sessionsCount: number;
  lastPlayedOn: string | null;
  lastNote: { note: string; playedOn: string } | null;
  /** 0..1 rumo a `progressGoal`; null sem barra. */
  progress: number | null;
  progressGoal: ProgressGoal;
  progressDone: boolean;
  queuePosition: number | null;
  updatedAt: string;
}

export interface LibraryList {
  items: LibraryItem[];
}

// Previsão do backlog (GET /api/stats/forecast; o contrato completo fica em src/shared/forecast.ts).

export type ForecastStatus = "playing" | "backlog" | "paused";

export interface ForecastGame {
  gameId: number;
  igdbId: number;
  name: string;
  coverImageId: string | null;
  status: ForecastStatus;
  /** Posição na fila de Próximos (1 = o próximo); null fora da fila. */
  queueRank: number | null;
  minutesPlayed: number;
  targetMinutes: number;
  remainingMinutes: number;
  source: "igdb" | "hours";
  /** Já passou do tempo estimado sem zerar: conta um resto mínimo. */
  overtime: boolean;
  /** Quando um jogo da fila entra no lugar de um que terminou; null nos em andamento. */
  startOn: string | null;
  /** Quando termina no ritmo atual; null se passar de 3 anos ou sem ritmo. */
  finishOn: string | null;
}

export interface ForecastSkipped {
  gameId: number;
  igdbId: number;
  name: string;
  coverImageId: string | null;
  status: ForecastStatus;
  queueRank: number | null;
}

export interface ForecastFinish {
  /** null sem ritmo ou se passar de 3 anos. */
  on: string | null;
  days: number | null;
}

export interface BacklogForecast {
  today: string;
  games: ForecastGame[];
  unknown: ForecastSkipped[];
  excluded: ForecastSkipped[];
  totalRemainingMinutes: number;
  habit: { days: number; dailyAverage: number; sparse: boolean };
  endless: { gameId: number; igdbId: number; name: string; coverImageId: string | null; minutesPerDay: number }[];
  endlessMinutesPerDay: number;
  finish: ForecastFinish;
  optimistic: ForecastFinish;
  pessimistic: ForecastFinish;
  withoutEndless: ForecastFinish | null;
}

export interface ForecastQuery {
  statuses?: ForecastStatus[];
  goal?: CompletionType;
  exclude?: number[];
}

/** Resultado da busca no IGDB (GET /api/igdb/search). */
export interface IgdbGameSummary {
  igdbId: number;
  name: string;
  coverImageId: string | null;
  platforms: string[];
  genres: string[];
  releaseYear: number | null;
  /** Ex.: "Jogo", "Remaster", "Port": ajuda a escolher a versão certa. */
  gameType: string | null;
}

// Sincronização de um jogo com a Steam (POST /api/library/:gameId/steam/sync; contrato em src/shared/steam.ts).

export interface SteamGameSync {
  gameId: number;
  name: string;
  /** null: o jogo não está na Steam. */
  appId: number | null;
  /** O jogo está na conta Steam (as horas só vêm nesse caso). */
  owned: boolean;
  steamMinutes: number | null;
  newUnlocks: number;
  /** Minutos jogados na Steam desde a última sincronização que viraram sessões. */
  sessionMinutes: number;
  /** A lista de conquistas da Steam foi ligada agora. */
  linkedSet: boolean;
  error: string | null;
}
