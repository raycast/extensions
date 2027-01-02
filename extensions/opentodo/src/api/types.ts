/**
 * Complete TypeScript definitions for the OpenTodo HTTP API v1.
 * Follows OpenTodo v1 additive stability: unknown fields are tolerated on reads,
 * and write payloads only include mutable fields accepted by strict JSON decoding.
 */

export type WorkspaceFeatureKey =
  | "notes"
  | "calendar"
  | "habits"
  | "time-tracking"
  | "focus"
  | "routines"
  | "reviews"
  | "locations";

export const ALL_WORKSPACE_FEATURES: readonly WorkspaceFeatureKey[] = [
  "notes",
  "calendar",
  "habits",
  "time-tracking",
  "focus",
  "routines",
  "reviews",
  "locations",
] as const;

export type WorkspaceFeatures = Partial<Record<WorkspaceFeatureKey, boolean>>;

export type WorkspaceRole = "owner" | "admin" | "member";

export interface WorkspaceMember {
  userId?: string;
  user_id?: string;
  id?: string;
  email?: string;
  name?: string;
  displayName?: string;
  role: WorkspaceRole;
}

export interface WorkspaceGroup {
  id: string;
  name: string;
  memberIds?: string[];
}

export interface Workspace {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  default?: boolean;
  role?: WorkspaceRole;
  ownerId?: string;
  owner_id?: string;
  features?: WorkspaceFeatures;
  members?: WorkspaceMember[];
  groups?: WorkspaceGroup[];
}

export interface ClosedListConfig {
  limit?: number;
  focus_date?: string | null;
  focus?: string[];
  slots_date?: string | null;
  slots?: string[];
}

export interface MeResponse {
  user?: {
    id: string;
    email?: string;
    name?: string;
    displayName?: string;
    role?: string;
  };
  auth?: {
    method: "session" | "token";
    scope: "full" | "read" | "agent" | "admin" | "app" | string;
    token_id?: string;
    token_name?: string;
    writes_allowed?: boolean;
    writes_denied?: string;
  };
  encryption?: {
    enabled: boolean;
    keyVersion?: number;
  };
  minClientVersion?: string;
  day_parts?: boolean;
  energy_levels?: boolean;
  time_sectors?: boolean;
  keep_open_subtasks?: boolean;
  favourites?: string[];
  closed_list?: ClosedListConfig | null;
  automations?: {
    enabled?: boolean;
  };
  agent_excluded_projects?: string[];
}

export interface HealthResponse {
  status: string;
  version?: string;
  app_sign_in?: boolean;
  app_sso?: boolean;
}

export type TaskPriority = 1 | 2 | 3 | 4;
export type DayPart = "morning" | "afternoon";
export type EnergyLevel = "deep" | "medium" | "low";
// Some servers also return a fourth level. Preserve it without offering it
// as a new value on servers that only accept the three standard levels.
export type TaskEnergyLevel = EnergyLevel | "minimal";
export type FlowMode = "" | "parallel" | "sequential" | "area";
export type ProjectStatus = "active" | "maintenance";

export interface TaskDue {
  date: string; // YYYY-MM-DD
  time?: string | null; // HH:MM
  tz?: string | null; // IANA timezone (only valid when time is set)
}

export interface TimeBlock {
  date: string;
  time: string;
  minutes: number;
}

export interface TaskLocation {
  name?: string;
  address?: string;
  lat?: number;
  lon?: number;
  place_id?: string;
}

export interface TaskOrigin {
  kind: "url" | "email" | "issue" | "import" | "obsidian" | "form" | string;
  provider?: string;
  id?: string;
  url?: string;
  title?: string;
}

export interface NoteAppendItem {
  id: string;
  text: string;
}

export interface SplitFromRef {
  series: string;
  date: string;
}

export type CustomFieldValue = string | number | boolean | null;

export interface TaskState {
  workspace_id: string;
  available: boolean;
  blocked: boolean;
  waiting_in_sequence: boolean;
  blocks: number;
}

export interface Task {
  id: string;
  /** Read-only state joined from GET /tasks?include_state=true. */
  task_state?: TaskState;
  title?: string | null;
  description?: string | null;
  notes_doc?: string | null;
  body_version?: string | null;
  appends?: NoteAppendItem[];
  project_id?: string | null;
  section_id?: string | null;
  parent_id?: string | null;
  workspace_id?: string | null;
  priority?: TaskPriority;
  due?: TaskDue | null;
  time_blocks?: TimeBlock[];
  deadline?: string | null; // YYYY-MM-DD
  start?: string | null; // YYYY-MM-DD or "someday"
  start_time?: string | null;
  span?: boolean;
  evening?: boolean;
  day_part?: DayPart | null;
  energy?: TaskEnergyLevel | null;
  sector?: string | null; // YYYY-Www | YYYY-MM | YYYY-Qn
  estimate_minutes?: number | null;
  labels?: string[];
  blocked_by?: string[];
  recurrence?: string | null;
  series_id?: string | null;
  occurrence_date?: string | null;
  split_from?: SplitFromRef | null;
  habit?: boolean;
  habit_tiny?: string | null;
  habit_anchor?: string | null;
  habit_color?: string | null;
  habit_target?: number | null;
  habit_period?: "week" | "month" | null;
  habit_amount?: number | null;
  habit_step?: number | null;
  habit_unit?: string | null;
  habit_graduated_at?: number | null;
  skipped?: boolean;
  tiny?: boolean;
  assignee_id?: string | null;
  rotation?: string[];
  location?: TaskLocation | null;
  origin?: TaskOrigin | null;
  fields?: Record<string, CustomFieldValue>;
  flow_mode?: "" | "parallel" | "sequential";
  billable?: boolean;
  billing_text?: string | null;
  requester?: string | null;
  request_status?: string | null;
  position?: number;
  completed_at?: number | null;
  completed_by?: string | null;
  created_at?: number;
  deleted_at?: number | null;
  // Response annotations on reusable-list creates
  reused?: "reopened" | "open" | "unavailable";
}

export interface TaskCreateInput {
  title: string;
  description?: string;
  project_id?: string | null;
  section_id?: string | null;
  parent_id?: string | null;
  workspace_id?: string | null;
  priority?: TaskPriority;
  due?: TaskDue | null;
  deadline?: string | null;
  start?: string | null;
  start_time?: string | null;
  span?: boolean;
  evening?: boolean;
  day_part?: DayPart | null;
  energy?: TaskEnergyLevel | null;
  sector?: string | null;
  estimate_minutes?: number | null;
  labels?: string[];
  blocked_by?: string[];
  recurrence?: string | null;
  habit?: boolean;
  habit_tiny?: string | null;
  habit_anchor?: string | null;
  habit_color?: string | null;
  habit_target?: number | null;
  habit_period?: "week" | "month" | null;
  habit_amount?: number | null;
  habit_step?: number | null;
  habit_unit?: string | null;
  assignee_id?: string | null;
  location?: TaskLocation | null;
  origin?: TaskOrigin | null;
  fields?: Record<string, CustomFieldValue>;
  flow_mode?: "" | "parallel" | "sequential";
  billable?: boolean;
  billing_text?: string | null;
  position?: number;
  completed_at?: number | null;
  reuse?: boolean;
}

export type TaskPatchInput = Partial<Omit<TaskCreateInput, "reuse">> & {
  time_blocks?: TimeBlock[];
  habit_graduated_at?: number | null;
  deleted_at?: number | null;
};

export interface Project {
  id: string;
  name: string;
  color?: string | null;
  icon?: string | null;
  position?: number;
  archived?: boolean;
  parent_id?: string | null;
  workspace_id?: string | null;
  description?: string | null;
  notes_doc?: string | null;
  body_version?: string | null;
  flow_mode?: FlowMode;
  status?: ProjectStatus;
  no_next_action?: boolean;
  reusable?: boolean;
  aisles?: boolean;
  billable?: boolean;
  desk?: boolean;
  role?: WorkspaceRole | "editor" | "viewer";
  owner_id?: string;
  created_at?: number;
  deleted_at?: number | null;
}

export interface ProjectCreateInput {
  name: string;
  color?: string | null;
  icon?: string | null;
  position?: number;
  archived?: boolean;
  parent_id?: string | null;
  workspace_id?: string | null;
  description?: string | null;
  flow_mode?: FlowMode;
  status?: ProjectStatus;
  reusable?: boolean;
  aisles?: boolean;
  billable?: boolean;
}

export type ProjectPatchInput = Partial<ProjectCreateInput> & {
  deleted_at?: number | null;
};

export type AisleKey =
  | "produce"
  | "bakery"
  | "dairy"
  | "meat"
  | "frozen"
  | "pantry"
  | "drinks"
  | "household"
  | "personal";

export interface Section {
  id: string;
  name: string;
  project_id: string;
  position?: number;
  color?: string | null;
  icon?: string | null;
  flow_mode?: "" | "parallel" | "sequential";
  aisle?: AisleKey | null;
  archived_at?: number | null;
  deleted_at?: number | null;
}

export interface SectionCreateInput {
  name: string;
  project_id: string;
  position?: number;
  color?: string | null;
  icon?: string | null;
  flow_mode?: "" | "parallel" | "sequential";
  aisle?: AisleKey | null;
}

export type SectionPatchInput = Partial<Omit<SectionCreateInput, "project_id">>;

export interface Label {
  id: string;
  name: string;
  color?: string | null;
  icon?: string | null;
  position?: number;
  workspace_id?: string | null;
  deleted_at?: number | null;
}

export interface LabelCreateInput {
  name: string;
  color?: string | null;
  icon?: string | null;
  position?: number;
  workspace_id?: string | null;
}

export type LabelPatchInput = Partial<LabelCreateInput>;

export type CustomFieldType =
  "text" | "number" | "date" | "choice" | "link" | "checkbox";

export interface CustomFieldDef {
  id: string;
  name: string;
  type: CustomFieldType;
  project_id?: string | null;
  workspace_id?: string | null; // "*" = global
  options?: string | null; // newline-separated for choice
  position?: number;
  deleted_at?: number | null;
}

export interface SavedView {
  id: string;
  name: string;
  query?: string;
  kind?: "list" | "dashboard";
  group_by?: string | null;
  sort_by?: string | null;
  sort_dir?: "asc" | "desc" | null;
  pinned?: boolean;
  position?: number;
  color?: string | null;
  icon?: string | null;
  layout?: "list" | "board";
  show_completed?: boolean;
  panels?: string[];
  workspace_id?: string | null;
  deleted_at?: number | null;
}

export interface SavedViewCreateInput {
  name: string;
  query: string;
  kind?: "list" | "dashboard";
  color?: string | null;
  icon?: string | null;
  pinned?: boolean;
  workspace_id?: string | null;
}

export interface Note {
  /** Personal favourite. Only the pin endpoint can change it. */
  pinned?: boolean;
  id: string;
  title?: string | null;
  description?: string | null;
  notes_doc?: string | null;
  body_version?: string | null;
  appends?: NoteAppendItem[];
  project_id?: string | null;
  workspace_id?: string | null;
  labels?: string[];
  day?: string | null; // YYYY-MM-DD for daily notes
  template?: boolean;
  position?: number;
  created_at?: number;
  updated_at?: number;
  deleted_at?: number | null;
}

export interface NoteCreateInput {
  title: string;
  description?: string;
  project_id?: string | null;
  workspace_id?: string | null;
  labels?: string[];
  template?: boolean;
  position?: number;
}

export type NotePatchInput = Partial<NoteCreateInput> & {
  deleted_at?: number | null;
};

export interface Objective {
  id: string;
  title: string;
  period: string; // YYYY-Qn or YYYY-Www
  position?: number;
  done_at?: number; // 0 when open, Unix ms when completed
  created_at?: number;
  deleted_at?: number | null;
}

export interface ObjectiveCreateInput {
  title: string;
  period: string;
  position?: number;
}

export interface ObjectivePatchInput {
  title?: string;
  period?: string;
  position?: number;
  done_at?: number;
}

export type ReminderKind =
  "relative" | "absolute" | "deadline" | "arrive" | "leave";

export interface Reminder {
  id: string;
  task_id: string;
  kind: ReminderKind;
  offset_minutes?: number | null;
  fire_at?: number | null;
  radius_m?: number | null;
  urgent?: boolean;
  delivered_at?: number | null;
  dismissed_at?: number | null;
  deleted_at?: number | null;
}

export interface ReminderCreateInput {
  task_id: string;
  kind: ReminderKind;
  offset_minutes?: number | null;
  fire_at?: number | null;
  radius_m?: number | null;
  urgent?: boolean;
}

export type HabitDayState =
  | "done"
  | "tiny"
  | "partial"
  | "skipped"
  | "missed"
  | "rest"
  | "pending"
  | "upcoming";

export interface HabitUntrustedText {
  title: string;
  tiny?: string;
  anchor?: string;
  unit?: string;
}

export interface HabitSummary {
  id: string;
  untrusted_text: HabitUntrustedText;
  project_id?: string | null;
  rule: string;
  day_part?: DayPart | "evening" | null;
  current_date?: string | null;
  pending?: boolean;
  overdue?: boolean;
  kept: number;
  kept_of: number;
  strength: number;
  streak: number;
  best_streak: number;
  at_risk?: boolean;
  back_on_track?: boolean;
  kept_days?: number;
  graduated_at?: string | null;
  target?: number | null;
  period?: "week" | "month" | null;
  met?: boolean;
  amount?: number | null;
  step?: number | null;
  today_amount?: number | null;
}

export interface HabitListResponse {
  habits: HabitSummary[];
  today: string;
}

export interface HabitDayEntry {
  date: string;
  state: HabitDayState;
  amount?: number | null;
  untrusted_text?: {
    note?: string;
  };
}

export interface HabitDetailResponse {
  habit: HabitSummary;
  days: HabitDayEntry[];
  server_time?: number;
}

export interface HabitLogInput {
  state?: "done" | "tiny" | "skipped" | "clear";
  amount?: number;
  set_amount?: number;
  date?: string;
  note?: string;
  timezone?: string;
}

export interface FocusMetadata {
  mode: "pomodoro" | "flowtime" | "countdown" | string;
  session?: number;
  plannedEndAt?: number | null;
}

export interface TimeEntry {
  id: string;
  taskId: string;
  userId?: string;
  startedAt: number;
  endedAt: number | null;
  minutes?: number;
  note?: string | null;
  deviceId?: string | null;
  taskTitle?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  focus?: FocusMetadata | null;
}

export interface Comment {
  id: string;
  task_id?: string;
  body: string;
  author_id?: string;
  author_name?: string;
  author_email?: string;
  parent_id?: string | null;
  reactions?: Record<string, string[]>;
  created_at: number;
  updated_at?: number;
  deleted_at?: number | null;
}

export type CommentReaction =
  "thumbs_up" | "heart" | "check" | "eyes" | "party" | "question";

export interface Attachment {
  id: string;
  task_id?: string | null;
  note_id?: string | null;
  name?: string;
  url?: string;
  mime?: string;
  size?: number;
  created_at?: number;
}

export interface QuickAddParsedLabel {
  id?: string;
  name: string;
}

export interface QuickAddParsedReminder {
  kind: "relative" | "absolute" | "deadline";
  offset_minutes?: number;
  date?: string;
  time?: string;
}

export interface QuickAddParseResponse {
  title: string;
  fields: {
    due?: TaskDue | null;
    deadline?: string | null;
    start?: string | null;
    start_time?: string | null;
    evening?: boolean;
    day_part?: DayPart | null;
    energy?: TaskEnergyLevel | null;
    sector?: string | null;
    project_id?: string | null;
    priority?: TaskPriority | null;
    estimate_minutes?: number | null;
    recurrence?: string | null;
    labels?: QuickAddParsedLabel[];
    spent_minutes?: number | null;
    reminders?: QuickAddParsedReminder[];
    links?: string[];
  };
  chips?: Array<{ kind: string; text: string; start: number; end: number }>;
  unmatched?: string[];
  origin?: TaskOrigin | null;
}

export interface RoutineRule {
  id: string;
  name: string;
  enabled?: boolean;
  paused?: boolean;
  trigger?: {
    kind?: string;
    [key: string]: unknown;
  };
  steps?: Array<{
    kind?: string;
    [key: string]: unknown;
  }>;
  workspace_id?: string | null;
  project_id?: string | null;
  created_at?: number;
  deleted_at?: number | null;
}

export interface RoutineRun {
  id: string;
  rule_id: string;
  rule_name?: string;
  outcome?: string;
  summary?: string;
  started_at?: number;
  finished_at?: number;
  undone_at?: number | null;
  can_undo?: boolean;
}

export interface RoutineProposal {
  id: string;
  rule_id: string;
  rule_name?: string;
  summary?: string;
  text?: string;
  created_at?: number;
  expires_at?: number;
}

export interface ActivityEvent {
  id?: string;
  kind?: string;
  action?: string;
  actor_id?: string;
  actor_name?: string;
  entity_type?: string;
  entity_id?: string;
  task_id?: string;
  task_title?: string;
  project_id?: string;
  project_name?: string;
  summary?: string;
  created_at?: number;
  ts?: number;
}

export interface AwayPeriod {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  projects?: string[];
  labels?: string[];
  pauseReminders?: boolean;
}

export interface TaskOccurrence {
  date: string;
  status?: "projected" | "completed" | "skipped" | "exception" | string;
  task_id?: string;
  completed_at?: number | null;
  skipped?: boolean;
}

export interface SavedPlace {
  id: string;
  name: string;
  address?: string;
  lat?: number;
  lon?: number;
}
