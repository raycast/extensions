export type CaptureKind = "Note" | "Quote" | "Highlight" | "Link" | "Idea";

export const CAPTURE_KINDS: readonly CaptureKind[] = ["Note", "Quote", "Highlight", "Link", "Idea"] as const;

export type DayEntryState = "planned" | "done" | "running" | "ended" | "reviewed";

export interface RaycastRunningSession {
  sessionId: string;
  taskId: string;
  title: string;
  started: string;
  pausedAt: string | null;
  pausedSeconds: number;
  plannedMinutes: number;
}

export interface RaycastNextDeepWork {
  sessionId: string;
  taskId: string;
  title: string;
  start: string;
  startLocal: string;
  minutes: number;
}

export interface RaycastTodayItem {
  id: string;
  taskId: string;
  title: string;
  kind: "task" | "session";
  start: string;
  startLocal: string;
  minutes: number;
  state: DayEntryState;
  taskDone: boolean;
  urgent: boolean;
}

export interface RaycastCapturedTask {
  id: string;
  title: string;
  deepWork: boolean;
}

export interface RaycastCounts {
  openToday: number;
  totalToday: number;
  capturedTasks: number;
  doneToday: number;
  focusMinutesToday: number;
  endedSessionsToday: number;
}

export interface RaycastStones {
  doingCount: number;
  totalDoingMoments: number;
  completedTaskCount: number;
  endedSessionCount: number;
  focusMinutesToday: number;
  isClosed: null;
}

export interface RaycastSavedPassage {
  id: string;
  text: string;
  credit: string;
  isHighlight: boolean;
  isFavorite: boolean;
}

export interface RaycastSnapshot {
  generatedAt: string;
  day: string;
  timeZone: string;
  running: RaycastRunningSession | null;
  nextDeepWork: RaycastNextDeepWork | null;
  todayItems: RaycastTodayItem[];
  capturedTasks: RaycastCapturedTask[];
  counts: RaycastCounts;
  stones: RaycastStones;
  savedPassages: RaycastSavedPassage[];
}

export interface CreateTaskInput {
  title: string;
  when?: string;
  lengthMinutes?: number;
  urgent?: boolean;
  notes?: string;
  tags?: string[];
  timeZone?: string;
  idempotencyKey?: string;
}

export interface CreateTaskReply {
  saved: boolean;
  delivery: "nudge_sent" | "next_sync" | "nothing_written";
  task: {
    id: string;
    title: string;
    when: string | null;
    lengthMinutes: number;
    unscheduled: boolean;
    urgent: boolean;
  };
}

export interface CompleteTaskReply {
  saved: boolean;
  changed: boolean;
  delivery: "nudge_sent" | "next_sync" | "nothing_written";
  task: {
    id: string;
    title: string;
    done: boolean;
    completedAt: string | null;
  };
}

export interface CreateCaptureInput {
  kind: CaptureKind;
  text: string;
  title?: string;
  source?: string;
  author?: string;
  tags?: string[];
  idempotencyKey?: string;
}

export interface CreateCaptureReply {
  saved: boolean;
  delivery: "nudge_sent" | "next_sync" | "nothing_written";
  capture: {
    id: string;
    kind: CaptureKind;
    title: string;
    created: string;
  };
}
