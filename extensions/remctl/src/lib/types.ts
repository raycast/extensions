export type Priority = "none" | "low" | "medium" | "high";

export type Recurrence = {
  frequency: "daily" | "weekly" | "monthly" | "yearly" | string;
  interval?: number;
  daysOfWeek?: number[];
  daysOfWeekDetailed?: { dayOfTheWeek: number; weekNumber: number }[];
  daysOfMonth?: number[];
  occurrenceCount?: number;
  endDate?: string;
};

export type Alarm = {
  id?: number;
  type: "absolute" | "relative" | "location" | string;
  date?: string;
  relativeOffsetMinutes?: number;
  label?: string;
  location?: { title?: string; latitude?: number; longitude?: number; radius?: number; proximity?: string };
};

export type Reminder = {
  id: number;
  title: string;
  list: string | null;
  listId?: number;
  objectUUID?: string;
  completed: boolean;
  completionDate?: string;
  flagged: boolean;
  urgent: boolean;
  priority: Priority;
  subtaskCount: number;
  isSubtask: boolean;
  parentID?: number;
  section?: string;
  dueDate?: string;
  displayDate?: string;
  allDay: boolean;
  createdDate?: string;
  recurrence?: Recurrence;
  alarms?: Alarm[];
  earlyReminder?: { label?: string; value?: number; unit?: string };
  notes?: string;
  tags?: string[];
  url?: string;
  links?: { url: string }[];
  attachments?: { filename?: string; type?: string; resolved?: boolean; resourceUri?: string }[];
  assignment?: { assignee?: { name?: string } } | null;
  subtasks?: Reminder[];
  deepLink: string;
  resourceUri?: string;
  revision?: string;
};

export type ReminderList = {
  id: number;
  title: string;
  listType: string;
  isGroup: boolean;
  isGroceries: boolean;
  sharingStatus: number;
  objectUUID: string;
  color?: { name?: string; hex?: string };
  badge?: { raw?: string; emoji?: string; symbol?: string };
  pinned: boolean;
  count?: number;
  parentListId?: number;
  group?: string;
  children?: string[];
};

export type Section = { id: number; title: string; listId: number; objectUUID: string };

export type SmartList = {
  id: number;
  objectUUID: string;
  name: string;
  kind: "built-in" | "custom" | string;
  smartListType?: string;
  pinned: boolean;
  count?: number | null;
  sections?: { id: string; name: string }[];
  filter?: { supported?: boolean; description?: string; match?: string };
};

export type Counts = { today: number; scheduled: number; flagged: number; all: number; completed: number };

/** One workspace read: every active reminder plus the sidebar. */
export type Snapshot = {
  items: Reminder[];
  lists: ReminderList[];
  sections: Section[];
  smartLists: SmartList[];
  counts: Counts;
  generatedAt: string;
};

export type WorkspacePage = Snapshot & { total: number; offset: number; limit: number; nextOffset: number | null };
