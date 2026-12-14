/** A configured, recurring break ("timeout"). */
export interface Timeout {
  id: string;
  name: string;
  enabled: boolean;
  /** Working time between two breaks, in seconds. */
  intervalSeconds: number;
  /** Length of the break itself, in seconds. */
  breakSeconds: number;
  /** Text shown on the break screen. */
  message: string;
  /** Whether the break screen offers a snooze button. */
  allowSnooze: boolean;
  /** How long a snooze postpones the break, in seconds. */
  snoozeSeconds: number;
  /** Maximum snoozes in a row; 0 means unlimited. */
  maxSnoozes: number;
  /** Whether the break screen offers a skip button. */
  allowSkip: boolean;
  /** Show a notification about a minute before the break starts. */
  notifyBefore: boolean;
  /** Weekdays (0 = Sunday ... 6 = Saturday) the timeout is active on. Empty means every day. */
  activeDays: number[];
  /** Optional start of the active time window, "HH:MM". */
  activeFrom?: string;
  /** Optional end of the active time window, "HH:MM". */
  activeUntil?: string;
  createdAt: number;
}

/** Runtime information for a single timeout. */
export interface TimeoutRuntime {
  /** Epoch ms at which the next break is due. */
  nextBreakAt: number;
  /** Number of snoozes since the last completed or skipped break. */
  snoozeCount: number;
  /** Epoch ms of the last completed break. */
  lastBreakAt?: number;
  /** The `nextBreakAt` value a "break is coming" notification was already sent for. */
  notifiedFor?: number;
  /** Set while the timeout is outside its active days / hours. */
  outsideSchedule?: boolean;
}

/** A break screen that is currently shown (or about to be shown). */
export interface ActiveBreak {
  /** Unique id of this break instance. */
  id: string;
  timeoutId: string;
  /** Process (group) id of the overlay. */
  pid: number;
  /** Epoch ms the break screen appears. */
  startsAt: number;
  /** Epoch ms the break ends, if it is neither snoozed nor skipped. */
  endsAt: number;
}

export interface RuntimeState {
  timeouts: Record<string, TimeoutRuntime>;
  /** Epoch ms until which all timeouts are paused; `-1` pauses indefinitely. */
  pausedUntil?: number;
  activeBreak?: ActiveBreak;
  /** Epoch ms of the last scheduler run, used to detect sleep. */
  lastTickAt?: number;
}

/** The overlay writes one of these into the results folder when it closes. */
export interface BreakResult {
  breakId: string;
  action: "completed" | "snoozed" | "skipped";
  /** Epoch ms the action happened. */
  at: number;
}

export interface Preferences {
  playSound: boolean;
  overlayOpacity: string;
  resetWhenIdle: boolean;
  idleResetMinutes: string;
  defaultPauseMinutes: string;
}
