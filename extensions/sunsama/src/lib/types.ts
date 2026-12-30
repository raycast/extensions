/** Shared domain types for the Sunsama extension (MCP backed). */

/** A subtask as entered in a form, before it is sent to Sunsama. */
export interface SubtaskInput {
  title: string;
}

/** A channel from the MCP channel search. */
export interface Channel {
  id: string;
  name: string;
  isCategory?: boolean;
  categoryName?: string | null;
}

/** Sunsama's priority for a task on its day. */
export type DailyPriority = "urgent" | "important" | "normal" | "low";

/** A weekly objective. */
export interface Objective {
  id: string;
  title: string;
  completed: boolean;
  /** Notes as Markdown. */
  notes?: string;
}

/** Arguments for creating a task. */
export interface CreateTaskInput {
  /** Optional when a URL is given — Sunsama titles the task from the linked item. */
  title?: string;
  day: string; // YYYY-MM-DD
  notes?: string; // Markdown
  /** Channel name; the server assigns the closest match. */
  channel?: string;
  timeEstimate?: number; // minutes
  subtasks?: SubtaskInput[];
  /** A link to natively attach (Trello/GitHub/Todoist/ClickUp/… or any web page). */
  url?: string;
  position?: "top" | "bottom";
  /** Parallel shares calendar time with its neighbours; Focused is the default. */
  parallel?: boolean;
  priority?: DailyPriority;
  dueDate?: string; // YYYY-MM-DD
  objectiveId?: string;
}

/** A subtask in the UI. */
export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  timeEstimate?: number; // minutes
  /** Whether this subtask is the one the active timer is running on. */
  isRunning: boolean;
  /**
   * ISO start of the running session — only set when the server actually
   * reports one, so the elapsed display is never invented.
   */
  timerStart?: string;
}

/** A task in the UI, projected from the MCP task JSON. */
export interface Task {
  id: string;
  title: string;
  /** Notes converted from Sunsama's HTML to Markdown. */
  notes?: string;
  completed: boolean;
  timeEstimate?: number; // minutes
  channelName?: string;
  /** The day the task is scheduled to, YYYY-MM-DD. */
  scheduledDate?: string;
  /** Parallel tasks share time with each other; Focused ones don't. */
  parallel?: boolean;
  priority?: DailyPriority;
  dueDate?: string; // YYYY-MM-DD
  /** The weekly objective the task is linked to. */
  objectiveId?: string;
  /** Openable URL of the task's integration (Trello/GitHub/ClickUp/…), if any. */
  integrationUrl?: string;
  /** The integration's service name (e.g. "trello", "github"), if any. */
  integrationService?: string;
  subtasks: Subtask[];
  /** Whether a timer is running on this task or any of its subtasks. */
  isRunning: boolean;
  /**
   * ISO start of the running session, when the server reports one. Drives the
   * live ticking display; absent means "running, but elapsed is unknown".
   */
  timerStart?: string;
  /** How many timers split the time while this one runs; 1 when it's alone. */
  timerShare?: number;
  /**
   * Seconds tracked on the task as Sunsama reported them. The total already
   * includes a session that was running at the time.
   */
  trackedSeconds: number;
  /** When `trackedSeconds` was read (ms since epoch). */
  trackedAt?: number;
  /** Whether the task's *own* timer is running (drives the Start/Stop action). */
  ownTimerRunning: boolean;
  /** Display start time of the task's earliest calendar slot, e.g. "9:30 AM". */
  startTime?: string;
  /** Every calendar slot the task is projected onto, e.g. "9:30 AM – 10:00 AM". */
  timeSlots: string[];
  /** Category the channel sits under (e.g. "Work"). */
  category?: string;
  /** External id of the linked item in its service. */
  integrationId?: string;
  /** Account the linked item lives under (e.g. a Google Tasks email). */
  integrationAccount?: string;
  /** Calendar service the task was imported from (e.g. "googleCalendar"). */
  importedFrom?: string;
  createdAt?: string; // ISO
  lastModified?: string; // ISO
}
