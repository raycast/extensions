import { Schema } from "effect";

export const TASK_STATUSES = ["todo", "doing", "blocked", "waiting", "done", "dropped"] as const;
export const TaskStatus = Schema.Literals(TASK_STATUSES);
export type TaskStatus = typeof TaskStatus.Type;

/** Plain words for each status, as people read them. */
export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do",
  doing: "In progress",
  blocked: "Blocked",
  waiting: "Waiting",
  done: "Done",
  dropped: "Dropped",
};

export const isClosed = (s: TaskStatus) => s === "done" || s === "dropped";

export const DayKey = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/));
export type DayKey = typeof DayKey.Type;

export const GROUP_BYS = ["project", "person", "status", "day"] as const;
export const GroupBy = Schema.Literals(GROUP_BYS);
export type GroupBy = typeof GroupBy.Type;

export const CarryMode = Schema.Literals(["auto", "tray"]);
export type CarryMode = typeof CarryMode.Type;

// Personal or work: every task and meeting note belongs to one, so work can be shown alone (screen sharing).
export const AREAS = ["personal", "work"] as const;
export const Area = Schema.Literals(AREAS);
export type Area = typeof Area.Type;

// A meeting note, or the retro that closes a sprint. A retro is always work.
export const NOTE_KINDS = ["meeting", "retro"] as const;
export const NoteKind = Schema.Literals(NOTE_KINDS);
export type NoteKind = typeof NoteKind.Type;

export const Tags = Schema.Array(Schema.String);

export class Me extends Schema.Class<Me>("Me")({
  id: Schema.String,
  email: Schema.String,
  name: Schema.String,
  carryMode: CarryMode,
  defaultArea: Area,
}) {}

export class Task extends Schema.Class<Task>("Task")({
  id: Schema.String,
  title: Schema.String,
  status: TaskStatus,
  area: Area,
  day: Schema.NullOr(DayKey),
  tags: Tags,
  people: Tags,
  notes: Schema.String,
  deps: Schema.Array(Schema.String),
  slip: Schema.Int,
  sourceNoteId: Schema.NullOr(Schema.String),
  sourceNoteTitle: Schema.NullOr(Schema.String),
  doneOn: Schema.NullOr(DayKey),
  archivedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
}) {}

export const TaskCreate = Schema.Struct({
  title: Schema.NonEmptyString,
  status: Schema.optional(TaskStatus),
  // Omitted: the user's default area.
  area: Schema.optional(Area),
  day: Schema.optional(Schema.NullOr(DayKey)),
  tags: Schema.optional(Tags),
  people: Schema.optional(Tags),
  notes: Schema.optional(Schema.String),
  deps: Schema.optional(Schema.Array(Schema.String)),
  today: DayKey,
});
export type TaskCreate = typeof TaskCreate.Type;

export const TaskUpdate = Schema.Struct({
  title: Schema.optional(Schema.NonEmptyString),
  status: Schema.optional(TaskStatus),
  area: Schema.optional(Area),
  day: Schema.optional(Schema.NullOr(DayKey)),
  tags: Schema.optional(Tags),
  people: Schema.optional(Tags),
  notes: Schema.optional(Schema.String),
  deps: Schema.optional(Schema.Array(Schema.String)),
  carried: Schema.optional(Schema.Boolean),
  // With status "done": the earlier day the work was really finished on, when it is only being ticked off now.
  doneOn: Schema.optional(DayKey),
  today: DayKey,
});
export type TaskUpdate = typeof TaskUpdate.Type;

export class Share extends Schema.Class<Share>("Share")({
  email: Schema.String,
  name: Schema.NullOr(Schema.String),
}) {}

export class Note extends Schema.Class<Note>("Note")({
  id: Schema.String,
  ownerId: Schema.String,
  ownerName: Schema.String,
  title: Schema.String,
  area: Area,
  kind: NoteKind,
  date: DayKey,
  time: Schema.String,
  text: Schema.String,
  tags: Tags,
  people: Tags,
  publicToken: Schema.NullOr(Schema.String),
  shares: Schema.Array(Share),
  canEdit: Schema.Boolean,
  archivedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
}) {}

export const NoteCreate = Schema.Struct({
  title: Schema.optional(Schema.String),
  // Omitted: the user's default area. Tasks from its "> " lines take it unless a line names another.
  area: Schema.optional(Area),
  // Omitted: a meeting. A retro is always work, whatever area is asked.
  kind: Schema.optional(NoteKind),
  date: DayKey,
  time: Schema.String,
  text: Schema.optional(Schema.String),
});
export type NoteCreate = typeof NoteCreate.Type;

export const NoteUpdate = Schema.Struct({
  title: Schema.optional(Schema.String),
  // Moves the tasks still linked to its "> " lines along with it.
  area: Schema.optional(Area),
  // Turning a note into a retro moves it to work.
  kind: Schema.optional(NoteKind),
  date: Schema.optional(DayKey),
  time: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
});
export type NoteUpdate = typeof NoteUpdate.Type;

export class SavedView extends Schema.Class<SavedView>("SavedView")({
  id: Schema.String,
  ownerId: Schema.String,
  ownerName: Schema.String,
  name: Schema.String,
  groupBy: GroupBy,
  filter: Schema.String,
  hideDone: Schema.Boolean,
  blockersOnly: Schema.Boolean,
  publicToken: Schema.NullOr(Schema.String),
  shares: Schema.Array(Share),
  canEdit: Schema.Boolean,
}) {}

export const ViewCreate = Schema.Struct({
  name: Schema.NonEmptyString,
  groupBy: GroupBy,
  filter: Schema.String,
  hideDone: Schema.Boolean,
  blockersOnly: Schema.Boolean,
});
export type ViewCreate = typeof ViewCreate.Type;

export const ViewUpdate = Schema.Struct({
  name: Schema.optional(Schema.NonEmptyString),
  groupBy: Schema.optional(GroupBy),
  filter: Schema.optional(Schema.String),
  hideDone: Schema.optional(Schema.Boolean),
  blockersOnly: Schema.optional(Schema.Boolean),
});
export type ViewUpdate = typeof ViewUpdate.Type;

export class SharedBoard extends Schema.Class<SharedBoard>("SharedBoard")({
  view: SavedView,
  tasks: Schema.Array(Task),
}) {}

export class PublicNote extends Schema.Class<PublicNote>("PublicNote")({
  note: Note,
  tasks: Schema.Array(Task),
}) {}

export class AuthOptions extends Schema.Class<AuthOptions>("AuthOptions")({
  password: Schema.Boolean,
  signup: Schema.Boolean,
  oidc: Schema.NullOr(Schema.String),
}) {}

export class Archive extends Schema.Class<Archive>("Archive")({
  tasks: Schema.Array(Task),
  notes: Schema.Array(Note),
}) {}

// A personal access token for scripts and agents. The secret itself is shown once, when it is created.
export class ApiToken extends Schema.Class<ApiToken>("ApiToken")({
  id: Schema.String,
  name: Schema.String,
  hint: Schema.String,
  createdAt: Schema.String,
  lastUsedAt: Schema.NullOr(Schema.String),
}) {}

export const ApiTokenCreate = Schema.Struct({ name: Schema.NonEmptyString });
export type ApiTokenCreate = typeof ApiTokenCreate.Type;

export class ApiTokenCreated extends Schema.Class<ApiTokenCreated>("ApiTokenCreated")({
  token: ApiToken,
  secret: Schema.String,
}) {}

export const ShareRequest = Schema.Struct({ email: Schema.String });
export const PublicLinkRequest = Schema.Struct({ enabled: Schema.Boolean });
export const TASK_EVENT_KINDS = ["done", "dropped", "reopened", "slipped", "blocked", "waiting", "freed"] as const;
export const TaskEventKind = Schema.Literals(TASK_EVENT_KINDS);
export type TaskEventKind = typeof TaskEventKind.Type;

// "slipped" means an unfinished task left the past day it was planned for (fromDay), carried to toDay or the inbox.
// "done" carries a toDay only when the task was ticked off late, for the earlier day it was finished on.
// "blocked" and "waiting" mean the task entered that status, "freed" that it left both. They are recorded since
// version 2.1: older stretches of blocked or waiting work have no events.
export class TaskEvent extends Schema.Class<TaskEvent>("TaskEvent")({
  taskId: Schema.String,
  kind: TaskEventKind,
  day: DayKey,
  fromDay: Schema.NullOr(DayKey),
  toDay: Schema.NullOr(DayKey),
  at: Schema.String,
}) {}

export class History extends Schema.Class<History>("History")({
  tasks: Schema.Array(Task),
  events: Schema.Array(TaskEvent),
}) {}

export const HistoryQuery = Schema.Struct({ from: DayKey, to: DayKey });

// A line noted during a sprint for the next retro. Private to its author.
export class RetroPoint extends Schema.Class<RetroPoint>("RetroPoint")({
  id: Schema.String,
  text: Schema.String,
  day: DayKey,
  createdAt: Schema.String,
}) {}

export const RetroPointCreate = Schema.Struct({ text: Schema.NonEmptyString, day: DayKey });
export type RetroPointCreate = typeof RetroPointCreate.Type;

export class StuckTask extends Schema.Class<StuckTask>("StuckTask")({
  task: Task,
  // When it last became blocked or waiting; null when that happened before such changes were recorded.
  since: Schema.NullOr(DayKey),
}) {}

// The user's stand-up update, work only.
export class Daily extends Schema.Class<Daily>("Daily")({
  day: DayKey,
  // The last day before this one with finished work; null when there is none.
  since: Schema.NullOr(DayKey),
  done: Schema.Array(Task),
  planned: Schema.Array(Task),
  stuck: Schema.Array(StuckTask),
}) {}

export const DailyQuery = Schema.Struct({ today: DayKey });

export class RetroStuck extends Schema.Class<RetroStuck>("RetroStuck")({
  task: Task,
  // Days spent blocked or waiting within the period; null when it started before such changes were recorded.
  days: Schema.NullOr(Schema.Int),
}) {}

export class RetroSlipped extends Schema.Class<RetroSlipped>("RetroSlipped")({ task: Task, times: Schema.Int }) {}

export class RetroNoteRef extends Schema.Class<RetroNoteRef>("RetroNoteRef")({
  id: Schema.String,
  title: Schema.String,
  date: DayKey,
}) {}

// What a retro looks back on, from the day after the previous retro to its own date. Only its owner sees it.
export class RetroPrep extends Schema.Class<RetroPrep>("RetroPrep")({
  from: DayKey,
  to: DayKey,
  // The retro note it prepares; null for the sprint in progress when no retro note is planned yet.
  note: Schema.NullOr(RetroNoteRef),
  previous: Schema.NullOr(RetroNoteRef),
  previousActions: Schema.Array(Task),
  points: Schema.Array(RetroPoint),
  stuck: Schema.Array(RetroStuck),
  slipped: Schema.Array(RetroSlipped),
  dropped: Schema.Array(Task),
  done: Schema.Int,
}) {}

export const RetroQuery = Schema.Struct({
  today: DayKey,
  // A retro note's id. Omitted: the next retro note from today on, or the sprint in progress.
  note: Schema.optional(Schema.String),
});
export const RolloverRequest = Schema.Struct({ today: DayKey });
export const RolloverResult = Schema.Struct({ rolled: Schema.Int });
export const SettingsUpdate = Schema.Struct({
  carryMode: Schema.optional(CarryMode),
  defaultArea: Schema.optional(Area),
});

export class NotFound extends Schema.TaggedError<NotFound>()(
  "NotFound",
  { message: Schema.String },
  {
    httpApiStatus: 404,
  },
) {}

export class Forbidden extends Schema.TaggedError<Forbidden>()(
  "Forbidden",
  { message: Schema.String },
  {
    httpApiStatus: 403,
  },
) {}

export class Invalid extends Schema.TaggedError<Invalid>()(
  "Invalid",
  { message: Schema.String },
  {
    httpApiStatus: 400,
  },
) {}
