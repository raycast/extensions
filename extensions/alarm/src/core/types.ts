export type RecurrenceKind =
  "none" | "daily" | "weekdays" | "weekends" | "weekly";

export interface RecurrenceRule {
  kind: RecurrenceKind;
  daysOfWeek?: number[];
}

export type AlarmStatus =
  | "scheduled"
  | "ringing"
  | "snoozed"
  | "auto_snoozing"
  | "missed"
  | "completed"
  | "disabled";

export interface Alarm {
  id: string;
  title: string;
  tags: string[];
  enabled: boolean;
  status: AlarmStatus;
  hour: number;
  minute: number;
  second: number;
  recurrence: RecurrenceRule;
  nextTriggerAt: string | null;
  /** Preserved target timestamp for one-time alarms across disable/re-enable. */
  scheduledFor?: string | null;
  /** Identifies one occurrence across UI and ringing transactions. */
  triggerToken: string | null;
  /** Original occurrence skipped by the user. */
  skippedUntil?: string | null;
  sound?: string;
  volume?: number;
  autoSnoozeEnabled?: boolean;
  autoSnoozeIntervalMinutes?: number;
  autoSnoozeMaxCount?: number | "unlimited";
  autoSnoozeCount: number;
  ringingSessionId?: string | null;
  ringingSince?: string | null;
  lastTriggeredAt?: string | null;
  lastMissedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}
export const SYSTEM_SOUNDS =
  "Basso Blow Bottle Frog Funk Glass Hero Morse Ping Pop Purr Sosumi Submarine Tink".split(
    " ",
  );
export interface AlarmSettings {
  defaultSound: string;
  soundVolume: number;
  ringDurationSeconds: number;
  autoSnoozeEnabled: boolean;
  autoSnoozeIntervalMinutes: number;
  autoSnoozeMaxCount: number | "unlimited";
  defaultSnoozeMinutes: number;
  menuBarDisplayMode: "smart" | "time" | "icon-only";
  hideMenuBarWhenEmpty: boolean;
}
export const DEFAULT_SETTINGS: AlarmSettings = {
  defaultSound: "Radar",
  soundVolume: 1,
  ringDurationSeconds: 45,
  autoSnoozeEnabled: true,
  autoSnoozeIntervalMinutes: 5,
  autoSnoozeMaxCount: 5,
  defaultSnoozeMinutes: 5,
  menuBarDisplayMode: "smart",
  hideMenuBarWhenEmpty: false,
};
export interface StoreData {
  version: 1;
  revision: number;
  updatedAt: string;
  alarms: Alarm[];
}
export interface RunnerLock {
  pid: number;
  sessionId: string;
  startedAt: string;
  timeoutSeconds?: number;
  alarmIds: string[];
}
