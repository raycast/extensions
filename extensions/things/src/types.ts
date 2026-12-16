export type CommandListName = 'inbox' | 'today' | 'anytime' | 'upcoming' | 'someday' | 'logbook' | 'trash';

// ---------------------------------------------------------------------------
// Flat AI-friendly types (used by the AI tools, distinct from the nested UI types)
// Field names follow Things' own vocabulary and match the write tools.
// ---------------------------------------------------------------------------

export type AiList = 'Inbox' | 'Today' | 'This Evening' | 'Anytime' | 'Upcoming' | 'Someday' | 'Logbook' | 'Trash';

/** A to-do or project. Fields without a value are omitted. */
export type AiItem = {
  id: string;
  type: 'to-do' | 'project';
  title: string;
  /** Only present for closed items; absence means open. */
  status?: 'completed' | 'canceled';
  /** The list the item currently belongs to. Omitted when it cannot be determined. */
  list?: AiList;
  /** Start date (YYYY-MM-DD) the item is scheduled for. */
  when?: string;
  /** Deadline (YYYY-MM-DD). */
  deadline?: string;
  /** true when the deadline is in the past and the item is still open. */
  overdue?: boolean;
  /** Schedule of a repeating item, for example "Repeat every week on Monday". Omitted for non-repeating items. */
  repeats?: string;
  /** Date (YYYY-MM-DD) the item was completed or canceled. */
  completedAt?: string;
  tags?: string[];
  project?: { id: string; name: string };
  /** Heading inside the project the to-do sits under. */
  heading?: string;
  area?: { id: string; name: string };
  hasNotes?: boolean;
  /** Checklist progress, for example "2/5" (done/total). */
  checklist?: string;
};

export type AiItemList = {
  /** Number of items matching before `limit` was applied. */
  total: number;
  items: AiItem[];
};

export type AiChecklistItem = { title: string; completed: boolean };

/** Item with its notes and, depending on the type, checklist or project structure. */
export type AiItemDetails = AiItem & {
  notes?: string;
  checklistItems?: AiChecklistItem[];
  /** Project only: names of the headings in the project. */
  headings?: string[];
  /** Project only: number of open to-dos in the project. */
  openTodos?: number;
};

export type AiOverviewProject = {
  id: string;
  name: string;
  when?: string;
  deadline?: string;
  tags?: string[];
  /** Number of open to-dos; omitted when the data source cannot tell. */
  openTodos?: number;
};

export type AiOverviewArea = {
  id: string;
  name: string;
  tags?: string[];
  projects: AiOverviewProject[];
};

export type AiOverview = {
  areas: AiOverviewArea[];
  /** Open projects that are not in any area. */
  projects: AiOverviewProject[];
  tags: string[];
};

export type Todo = {
  id: string;
  name: string;
  status: 'open' | 'completed' | 'canceled';
  tags: string;
  areaTags: string | null;
  project?: Project;
  area?: Area;
  dueDate: string;
  activationDate: string;
  creationDate: string;
  notes: string;
  isProject?: boolean;
  isRecurring?: boolean;
  dueDateIsRecurring?: boolean;
  repeats?: string;
  /** Fields below are only filled by the SQL path and only used by the AI tools. */
  headingName?: string;
  completionDate?: string;
  startKind?: number;
  startBucket?: number;
  checklistTotal?: number;
  checklistOpen?: number;
  isMasterWithOpenInstance?: boolean;
};

export type Project = {
  id: string;
  name: string;
  status: 'open' | 'completed' | 'canceled';
  tags: string;
  dueDate: string;
  activationDate: string;
  notes: string;
  area?: Area;
};

export type Area = {
  id: string;
  name: string;
  tags?: string;
};

export type List = { id: string; name: string; type: 'area' | 'project' };

export type TagWithParent = {
  name: string;
  parent: string | null;
};

export type CollectionMap = {
  tags: string[];
  tagsWithHierarchy: TagWithParent[];
  projects: Project[];
  areas: Area[];
  lists: List[];
};

export type QuickFindData = {
  areas: Array<{ id: string; name: string }>;
  projects: Array<{ id: string; name: string; areaName?: string }>;
  todos: Array<{ id: string; name: string; status: string; projectName?: string; areaName?: string }>;
};

export type ResolvedDates = {
  effectiveDeadline: string | null;
  effectiveStartDate: string | null;
  dueDateIsRecurring: boolean;
};

export type AddTodoParams = {
  title?: string;
  titles?: string;
  notes?: string;
  when?: string;
  deadline?: string;
  tags?: string;
  'checklist-items'?: string;
  'use-clipboard'?: string;
  'list-id'?: string;
  list?: string;
  'heading-id'?: string;
  heading?: string;
  completed?: boolean;
  canceled?: boolean;
  'show-quick-entry'?: boolean;
  reveal?: boolean;
  'creation-date'?: string;
  'completion-date'?: string;
};

export type UpdateTodoParams = {
  title?: string;
  notes?: string;
  'prepend-notes'?: string;
  'append-notes'?: string;
  when?: string;
  deadline?: string;
  tags?: string;
  'add-tags'?: string;
  'checklist-items'?: string;
  'prepend-checklist-items'?: string;
  'append-checklist-items'?: string;
  'use-clipboard'?: string;
  'list-id'?: string;
  list?: string;
  'heading-id'?: string;
  heading?: string;
  completed?: boolean;
  canceled?: boolean;
  'show-quick-entry'?: boolean;
  reveal?: boolean;
  duplicate?: boolean;
  'creation-date'?: string;
  'completion-date'?: string;
};

export type AddProjectParams = {
  title?: string;
  notes?: string;
  when?: string;
  deadline?: string;
  tags?: string;
  'area-id'?: string;
  area?: string;
  'to-dos'?: string;
  completed?: boolean;
  canceled?: boolean;
  reveal?: boolean;
  'creation-date'?: string;
  'completion-date'?: string;
};

export type UpdateProjectParams = {
  title?: string;
  notes?: string;
  'prepend-notes'?: string;
  'append-notes'?: string;
  when?: string;
  deadline?: string;
  tags?: string;
  'add-tags'?: string;
  'area-id'?: string;
  area?: string;
  completed?: boolean;
  canceled?: boolean;
  reveal?: boolean;
  duplicate?: boolean;
  'creation-date'?: string;
  'completion-date'?: string;
};
