import type { WorkPlan } from "./calendar";

export type Pause = {
  automatic?: true;
  start: string; // ISO
  end?: string; // ISO
};

export type Session = {
  automatic?: true;
  lastActivity?: string; // Only while automatically tracking.
  id: string;
  start: string; // ISO
  end?: string; // ISO
  pauses?: Pause[];
};

export type PendingGapSuggestion = {
  sessionId: string;
  suggestedEndIso: string;
  gapMs: number;
};

export type TrackingSettings = {
  enabled: boolean;
  stoppedOn?: string;
};

export type TrackingState = {
  message?: string;
  lastRunIso?: string;
  candidateIso?: string;
  activeId?: string;
  lastActivity?: string;
};

export type ReminderState = {
  activeId?: string;
  lastTickIso?: string;
  awakeSinceIso?: string;
  dismissedGapKey?: string;
  dismissedAwakeKey?: string;
  pendingGap?: PendingGapSuggestion;
};

export type Schedule = {
  targetHours: number;
  workDaysPerWeek: number;
};

export type Leave = "Vacation" | "Public Holiday" | "Sick Day" | "Time Off in Lieu";

export type DayType = Leave | "Regular Workday";

export type WorkCalendar = {
  plans?: WorkPlan[];
  schedule: Schedule;
  previous: (Schedule & { until: string })[];
  leave: Record<string, DayType>;
};

export type Adjustment = {
  id: string;
  date: string;
  amountMs: number;
  kind: "Payout" | "Correction";
  note: string;
};

export type OvertimeAccount = {
  start: string;
  openingMs: number;
  adjustments: Adjustment[];
};
