// Shapes returned by the TimesheetMe local API (backend/api/*.py). Only the fields the extension reads.

export type EntryStatus = "DRAFT" | "VALIDATED" | "REJECTED" | string;

export interface TimesheetEntry {
  customer: string | null;
  customer_name: string | null;
  project: string | null;
  project_name: string | null;
  activity: string | null;
  duration_minutes: number | null;
  start_time: string | null;
  end_time: string | null;
  status?: EntryStatus | null;
  source?: string | null;
}

export interface Timesheet {
  date: string;
  entries: TimesheetEntry[];
  total_duration_minutes?: number | null;
  is_closed?: boolean | null;
  is_day_off?: boolean | null;
}

export interface HoursSummary {
  tracked_hours: number;
  invoiceable_hours: number;
  tracked_minutes: number;
  invoiceable_minutes: number;
}

export interface CaptureStatus {
  captureEnabled: boolean;
  withinWorkHours: boolean;
  workHoursOverride: boolean;
  currentDay: string;
  currentTime: string;
  nextCaptureTime: string | null;
  reason: string | null;
}

export interface FocusStatus {
  active: boolean;
  project_id?: string;
  project_name?: string;
  customer_id?: string;
  customer_name?: string;
  end_time?: string;
  remaining_minutes?: number;
}

export interface Project {
  id: string;
  name: string;
  description?: string | null;
  hourly_rate?: number | null;
  color?: string | null;
}

export interface Customer {
  id: string;
  name: string;
  projects: string[];
}

export interface DisplayContext {
  default_hourly_rate: number;
  default_currency: string;
  language: string;
  work_day_end: string | null;
}

export interface CloseDayResult {
  success: boolean;
  message: string;
  is_closed: boolean;
  draft_billable_count?: number;
  validated_count?: number;
}

export interface NewEntry {
  customer_id: string;
  customer_name: string;
  project_id: string;
  project_name: string;
  activity: string;
  duration_hours: number;
  duration_minutes: number;
}

/** Content of <userData>/local-api.json (TimesheetMe/src/services/localApiDiscovery.ts) */
export interface ConnectionInfo {
  version: number;
  port: number;
  token: string;
  pid: number;
  appVersion?: string;
  startedAt?: string;
  build?: "direct" | "mas" | "msstore";
  /** Where it was read (added by the extension) */
  file: string;
}
