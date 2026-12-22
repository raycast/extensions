import { existsSync, readdirSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

import { executeSQL } from '@raycast/utils';
import dayjs from 'dayjs';
import type {
  AiChecklistItem,
  AiItemDetails,
  AiItemList,
  AiOverview,
  Area,
  CollectionMap,
  CommandListName,
  Project,
  QuickFindData,
  Todo,
} from './types';
import { organizeLists } from './helpers';
import { buildAiDetails, buildAiItemList, buildAiOverview, type AiFilter } from './ai-items';
import {
  NEXT_INSTANCE_PLACEHOLDER,
  REQUIRED_SCHEMA,
  getEndOfToday,
  assertPackedDateEncoding,
  describeRecurrence,
  resolveEffectiveDates,
} from './things-internals';

// Things stores its data in a SQLite database. Tries known locations in order:
//   1. ThingsData-*/Things Database.thingsdatabase/main.sqlite (modern)
//   2. Things Database.thingsSQLite (legacy fallback)
function findThingsDBPath(): string {
  const container = join(homedir(), 'Library', 'Group Containers', 'JLMPQHK86H.com.culturedcode.ThingsMac');

  const notFoundError = new Error(
    'Things database not found. Make sure Things is installed and Raycast has Full Disk Access in System Settings → Privacy & Security → Full Disk Access.',
  );

  if (!existsSync(container)) throw notFoundError;

  // Collect all candidate paths. The modern path requires a dynamic directory
  // name (ThingsData-*), so we resolve it via readdirSync.
  const candidates: string[] = [];

  const dataDir = readdirSync(container).find((e) => e.startsWith('ThingsData-'));
  if (dataDir) {
    candidates.push(join(container, dataDir, 'Things Database.thingsdatabase', 'main.sqlite'));
  }

  candidates.push(join(container, 'Things Database.thingsSQLite'));

  const found = candidates.find(existsSync);
  if (found) return found;

  throw notFoundError;
}

// Cached validated DB path. Re-resolved if the file no longer exists on disk
// (e.g. Things was reinstalled or the database file was moved), which also
// re-runs all assertions to catch schema changes after a Things update.
let _validatedDBPath: string | undefined;
async function getValidatedDBPath(): Promise<string> {
  if (_validatedDBPath && existsSync(_validatedDBPath)) return _validatedDBPath;
  const dbPath = findThingsDBPath();
  assertPackedDateEncoding();
  await assertDatabaseSchema(dbPath);
  _validatedDBPath = dbPath;
  return _validatedDBPath;
}

/**
 * Verify that the Things database contains all tables and columns required by
 * this extension. Uses a single sqlite_master query for all tables at once.
 * Throws a descriptive error if Things has changed its schema.
 */
async function assertDatabaseSchema(dbPath: string): Promise<void> {
  const tableNames = Object.keys(REQUIRED_SCHEMA)
    .map((t) => `'${t}'`)
    .join(', ');
  const rows = await executeSQL<{ table_name: string; column_name: string }>(
    dbPath,
    `SELECT m.name AS table_name, p.name AS column_name
     FROM sqlite_master m
     JOIN pragma_table_info(m.name) p
     WHERE m.type = 'table' AND m.name IN (${tableNames})`,
  );

  const found: Record<string, Set<string>> = {};
  for (const row of rows) {
    if (!found[row.table_name]) found[row.table_name] = new Set();
    found[row.table_name].add(row.column_name);
  }

  const schemaError = (detail: string) =>
    new Error(
      `Things updated and changed its internal database schema — please check for an extension update. ${detail}`,
    );

  for (const [table, columns] of Object.entries(REQUIRED_SCHEMA)) {
    if (!found[table]) throw schemaError(`Table "${table}" not found.`);
    const missing = columns.filter((c) => !found[table].has(c));
    if (missing.length) throw schemaError(`Missing column(s) in "${table}": ${missing.join(', ')}.`);
  }
}

/** Escape a string for safe embedding in a SQLite string literal. */
function sqlEscape(value: string): string {
  return value.replace(/'/g, "''");
}

/** Map a Things integer status to its string equivalent. */
function mapStatus(n: number | null): 'canceled' | 'completed' | 'open' {
  return n === 2 ? 'canceled' : n === 3 ? 'completed' : 'open';
}

/** SQL CASE expression that maps a Things integer status column to a string. */
const STATUS_CASE = (col: string) => `CASE ${col} WHEN 2 THEN 'canceled' WHEN 3 THEN 'completed' ELSE 'open' END`;

/** SQL subquery: GROUP_CONCAT of tag names for a task row (append `as colName` at the call site). */
const taskTagsSql = (tableAlias: string) =>
  `(SELECT GROUP_CONCAT(tg.title, ', ') FROM TMTaskTag tt JOIN TMTag tg ON tg.uuid = tt.tags WHERE tt.tasks = ${tableAlias}.uuid)`;

/** SQL subquery: GROUP_CONCAT of tag names for an area row (append `as colName` at the call site). */
const areaTagsSql = (tableAlias: string) =>
  `(SELECT GROUP_CONCAT(tg.title, ', ') FROM TMAreaTag at2 JOIN TMTag tg ON tg.uuid = at2.tags WHERE at2.areas = ${tableAlias}.uuid)`;

// Trashing a project does not set trashed on its child todos, so the parent's
// flag has to be checked explicitly. Requires a `p` join onto t.project, present
// in both TODO_JOINS and LIST_SELECT. COALESCE covers the rows where p is absent:
// a todo outside any project, or one whose project uuid no longer resolves.
const PARENT_PROJECT_NOT_TRASHED = `COALESCE(p.trashed, 0) = 0`;

type CollectionProjectRow = {
  id: string;
  name: string;
  status: string;
  notes: string;
  tags: string | null;
  deadline: number | null;
  startDate: number | null;
  nextInstanceStartDate: number | null;
  recurrenceRule: unknown;
  areaId: string | null;
  areaName: string | null;
  areaTags: string | null;
};

type CollectionAreaRow = { id: string; name: string; tags: string | null };

/** Batch query checklist items for multiple todos. Returns a dict keyed by todo uuid. */
async function queryChecklistItemsBatchSQL(
  dbPath: string,
  todoIds: string[],
): Promise<Record<string, AiChecklistItem[]>> {
  if (!todoIds.length) return {};
  const inClause = todoIds.map((id) => `'${sqlEscape(id)}'`).join(', ');
  const sql = `SELECT uuid as id, task, title, status FROM TMChecklistItem WHERE task IN (${inClause}) ORDER BY task, "index"`;
  const rows = await executeSQL<{ id: string; task: string; title: string; status: number }>(dbPath, sql);
  const result: Record<string, AiChecklistItem[]> = {};
  for (const r of rows) {
    if (!result[r.task]) result[r.task] = [];
    result[r.task].push({ title: r.title, completed: r.status === 3 });
  }
  return result;
}

// A repeating master's open instance, which points back at it via
// rt1_repeatingTemplate and may be materialized well ahead of its scheduled date.
const HAS_OPEN_INSTANCE = `
    EXISTS (
      SELECT 1 FROM TMTask i
      WHERE i.rt1_repeatingTemplate = t.uuid
        AND i.trashed = 0
        AND i.status = 0
    )`;

// Excludes recurring master templates that have at least one open instance. The
// instance row is shown in place of the master.
const EXCLUDE_MASTER_WHERE = `
  AND NOT (
    t.rt1_repeatingTemplate IS NULL
    AND t.rt1_recurrenceRule IS NOT NULL
    AND ${HAS_OPEN_INSTANCE}
  )`;

// To-dos placed under a project heading have `heading` set and `project` NULL, so
// the owning project is resolved through the heading (`h`) into `p`.
const LIST_SELECT = `
    SELECT
      t.uuid as id,
      t.title as name,
      t.deadline,
      t.startDate,
      t.start as startKind,
      t.startBucket,
      t.stopDate as stopDateRaw,
      h.title as headingName,
      (SELECT COUNT(*) FROM TMChecklistItem c WHERE c.task = t.uuid) as checklistTotal,
      (SELECT COUNT(*) FROM TMChecklistItem c WHERE c.task = t.uuid AND c.status = 0) as checklistOpen,
      (t.rt1_recurrenceRule IS NOT NULL AND t.rt1_repeatingTemplate IS NULL AND ${HAS_OPEN_INSTANCE}) as isMasterWithOpenInstance,
      NULLIF(t.rt1_nextInstanceStartDate, ${NEXT_INSTANCE_PLACEHOLDER}) as nextInstanceStartDate,
      CAST(t.rt1_recurrenceRule AS TEXT) as recurrenceRule,
      CAST(COALESCE(t.rt1_recurrenceRule, (SELECT r.rt1_recurrenceRule FROM TMTask r WHERE r.uuid = t.rt1_repeatingTemplate)) AS TEXT) as repeatRule,
      (t.rt1_recurrenceRule IS NOT NULL OR t.rt1_repeatingTemplate IS NOT NULL) as isRecurring,
      t.type,
      t.status,
      COALESCE(t.notes, '') as notes,
      ${taskTagsSql('t')} as tagList,
      p.uuid as projectId,
      p.title as projectName,
      p.status as projectStatus,
      NULLIF(p.deadline, 0) as projectDeadline,
      NULLIF(p.startDate, 0) as projectStartDate,
      NULLIF(p.rt1_nextInstanceStartDate, ${NEXT_INSTANCE_PLACEHOLDER}) as projectNextInstanceStartDate,
      CAST(p.rt1_recurrenceRule AS TEXT) as projectRecurrenceRule,
      COALESCE(p.notes, '') as projectNotes,
      ${taskTagsSql('p')} as projectTagList,
      pa.uuid as projectAreaId,
      pa.title as projectAreaName,
      a.uuid as areaId,
      a.title as areaName,
      (SELECT GROUP_CONCAT(tg.title, ', ') FROM TMAreaTag at2 JOIN TMTag tg ON tg.uuid = at2.tags WHERE at2.areas = COALESCE(a.uuid, pa.uuid)) as areaTagList,
      t.creationDate as creationDateRaw
    FROM TMTask t
    LEFT JOIN TMTask h ON t.heading = h.uuid
    LEFT JOIN TMTask p ON p.uuid = COALESCE(t.project, h.project)
    LEFT JOIN TMArea pa ON p.area = pa.uuid
    LEFT JOIN TMArea a ON t.area = a.uuid`;

type ListTodoRow = {
  id: string;
  name: string;
  deadline: number | null;
  startDate: number | null;
  startKind: number | null;
  startBucket: number | null;
  stopDateRaw: number | null;
  headingName: string | null;
  checklistTotal: number;
  checklistOpen: number;
  isMasterWithOpenInstance: number;
  nextInstanceStartDate: number | null;
  recurrenceRule: unknown;
  repeatRule: unknown;
  isRecurring: number;
  type: number;
  status: number;
  notes: string;
  tagList: string | null;
  projectId: string | null;
  projectName: string | null;
  projectStatus: number | null;
  projectDeadline: number | null;
  projectStartDate: number | null;
  projectNextInstanceStartDate: number | null;
  projectRecurrenceRule: unknown;
  projectNotes: string | null;
  projectTagList: string | null;
  projectAreaId: string | null;
  projectAreaName: string | null;
  areaId: string | null;
  areaName: string | null;
  areaTagList: string | null;
  creationDateRaw: number | null;
};

function mapListTodoRow(row: ListTodoRow): Todo {
  const { effectiveDeadline, effectiveStartDate, dueDateIsRecurring } = resolveEffectiveDates(
    row.startDate ?? 0,
    row.deadline ?? 0,
    row.nextInstanceStartDate ?? 0,
    row.recurrenceRule,
  );

  let project: Project | undefined;
  let area: Area | undefined;
  let areaTags: string | null = null;

  if (row.projectId) {
    let projectArea: Area | undefined;
    if (row.projectAreaId) {
      projectArea = { id: row.projectAreaId, name: row.projectAreaName ?? '' };
      areaTags = row.areaTagList ?? null;
    }
    const { effectiveDeadline: projDue, effectiveStartDate: projStart } = resolveEffectiveDates(
      row.projectStartDate ?? 0,
      row.projectDeadline ?? 0,
      row.projectNextInstanceStartDate ?? 0,
      row.projectRecurrenceRule,
    );
    project = {
      id: row.projectId,
      name: row.projectName ?? '',
      status: mapStatus(row.projectStatus),
      notes: row.projectNotes ?? '',
      tags: row.projectTagList ?? '',
      dueDate: projDue ?? '',
      activationDate: projStart ?? '',
      area: projectArea,
    };
  } else if (row.areaId) {
    area = { id: row.areaId, name: row.areaName ?? '' };
    areaTags = row.areaTagList ?? null;
  }

  const creationDate = row.creationDateRaw ? new Date(row.creationDateRaw * 1000).toISOString() : null;

  return {
    id: row.id,
    name: row.name,
    status: mapStatus(row.status),
    notes: row.notes,
    tags: row.tagList ?? '',
    dueDate: effectiveDeadline ?? '',
    activationDate: effectiveStartDate ?? '',
    creationDate: creationDate ?? '',
    isProject: row.type === 1,
    isRecurring: Boolean(row.isRecurring),
    repeats: row.isRecurring
      ? (describeRecurrence(row.repeatRule, row.type === 1 ? 'project' : 'to-do') ?? 'repeating')
      : undefined,
    dueDateIsRecurring,
    areaTags,
    project,
    area,
    headingName: row.headingName ?? undefined,
    completionDate: row.stopDateRaw ? dayjs.unix(row.stopDateRaw).format('YYYY-MM-DD') : undefined,
    startKind: row.startKind ?? undefined,
    startBucket: row.startBucket ?? undefined,
    checklistTotal: row.checklistTotal,
    checklistOpen: row.checklistOpen,
    isMasterWithOpenInstance: Boolean(row.isMasterWithOpenInstance),
  };
}

async function runListQuery(dbPath: string, sql: string): Promise<Todo[]> {
  const rows = await executeSQL<ListTodoRow>(dbPath, sql);
  return rows.map(mapListTodoRow);
}

// Open, unscheduled (start=0), not trashed. Sorted by user-defined index.
// Includes todos (type=0) and projects (type=1) — Things shows both in Inbox.
async function getInboxTodosFromDB(dbPath: string): Promise<Todo[]> {
  return runListQuery(
    dbPath,
    `
    ${LIST_SELECT}
    WHERE
      t.type IN (0, 1)
      AND t.trashed = 0
      AND t.status = 0
      AND t.start = 0
      AND ${PARENT_PROJECT_NOT_TRASHED}
    ORDER BY t."index" ASC
  `,
  );
}

// Open, scheduled for today or earlier (startDate <= end-of-today). Membership
// is date-driven: a scheduled item can still carry start=2 after its date has
// arrived, so both start values qualify and only the date decides.
// Includes todos (type=0) and projects (type=1) — Things shows both in Today.
// Excludes recurring master templates that have an active instance already scheduled.
async function getTodayTodosFromDB(dbPath: string): Promise<Todo[]> {
  const todayEnd = getEndOfToday();
  return runListQuery(
    dbPath,
    `
    ${LIST_SELECT}
    WHERE
      t.type IN (0, 1)
      AND t.trashed = 0
      AND t.status = 0
      AND t.start IN (1, 2)
      AND t.startDate IS NOT NULL
      AND t.startDate <= ${todayEnd}
      AND ${PARENT_PROJECT_NOT_TRASHED}
      ${EXCLUDE_MASTER_WHERE}
    ORDER BY t.todayIndex ASC, t."index" ASC
  `,
  );
}

// Anytime is built in two groups:
//   1. Today todos (type=0, start IN (1, 2), startDate <= today) — sorted by index.
//      Both start values qualify because a scheduled todo can still carry
//      start=2 after its date has arrived.
//   2. Rest todos  (type=0, start=1, startDate IS NULL or > today) — sorted by index
// Projects are not included. Todos inside Someday/Upcoming projects (project.start = 2) are excluded.
// Recurring master templates that have an active instance are excluded (the instance is shown instead).
async function getAnytimeTodosFromDB(dbPath: string): Promise<Todo[]> {
  const todayEnd = getEndOfToday();
  const [todayTodos, restTodos] = await Promise.all([
    runListQuery(
      dbPath,
      `
      ${LIST_SELECT}
      WHERE
        t.type = 0
        AND t.trashed = 0
        AND t.status = 0
        AND t.start IN (1, 2)
        AND t.startDate IS NOT NULL
        AND t.startDate <= ${todayEnd}
        AND ${PARENT_PROJECT_NOT_TRASHED}
        AND (p.uuid IS NULL OR p.start = 1)
        ${EXCLUDE_MASTER_WHERE}
      ORDER BY
        CASE WHEN p.uuid IS NULL THEN 0 ELSE 1 END ASC,
        p."index" ASC,
        t."index" DESC
    `,
    ),
    runListQuery(
      dbPath,
      `
      ${LIST_SELECT}
      WHERE
        t.type = 0
        AND t.trashed = 0
        AND t.status = 0
        AND t.start = 1
        AND (t.startDate IS NULL OR t.startDate > ${todayEnd})
        AND ${PARENT_PROJECT_NOT_TRASHED}
        AND (p.uuid IS NULL OR p.start = 1)
        ${EXCLUDE_MASTER_WHERE}
      ORDER BY
        CASE WHEN p.uuid IS NULL THEN 0 ELSE 1 END ASC,
        p."index" ASC,
        t."index" ASC
    `,
    ),
  ]);
  const seenIds = new Set(todayTodos.map((t) => t.id));
  return [...todayTodos, ...restTodos.filter((t) => !seenIds.has(t.id))];
}

// Open, start=2, scheduled strictly after today, OR a recurring master awaiting its
// next instance. Rows whose date has arrived belong to Today. A master
// qualifies via a known next instance date, or datelessly while an open instance
// exists (Things clears rt1_nextInstanceStartDate until that instance completes and
// computes the "future repeat" date internally, so no date is available to show).
// Includes todos (type=0) and projects (type=1). Dateless masters sort last.
async function getUpcomingTodosFromDB(dbPath: string): Promise<Todo[]> {
  const todayEnd = getEndOfToday();
  return runListQuery(
    dbPath,
    `
    ${LIST_SELECT}
    WHERE
      t.type IN (0, 1)
      AND t.trashed = 0
      AND t.status = 0
      AND t.start = 2
      AND ${PARENT_PROJECT_NOT_TRASHED}
      AND (
        (t.startDate IS NOT NULL AND t.startDate > ${todayEnd})
        OR (
          t.rt1_recurrenceRule IS NOT NULL
          AND t.rt1_repeatingTemplate IS NULL
          AND (
            (
              t.rt1_nextInstanceStartDate IS NOT NULL
              AND t.rt1_nextInstanceStartDate != ${NEXT_INSTANCE_PLACEHOLDER}
            )
            OR ${HAS_OPEN_INSTANCE}
          )
        )
      )
    ORDER BY
      COALESCE(t.startDate, NULLIF(t.rt1_nextInstanceStartDate, ${NEXT_INSTANCE_PLACEHOLDER})) IS NULL ASC,
      COALESCE(t.startDate, NULLIF(t.rt1_nextInstanceStartDate, ${NEXT_INSTANCE_PLACEHOLDER})) ASC,
      CASE WHEN p.uuid IS NULL THEN 0 ELSE 1 END ASC,
      p."index" ASC,
      CASE WHEN t.startDate IS NULL THEN 0 ELSE 1 END ASC,
      CASE WHEN t.todayIndex IS NULL OR t.todayIndex = 0 THEN 1 ELSE 0 END ASC,
      t.todayIndex ASC,
      t."index" DESC
  `,
  );
}

// Open, start=2, no concrete startDate, non-recurring.
// Recurring masters are excluded (they belong in Upcoming via next instance date).
// Includes todos (type=0) and projects (type=1). Sorted: todos first, then projects, each by index.
async function getSomedayTodosFromDB(dbPath: string): Promise<Todo[]> {
  return runListQuery(
    dbPath,
    `
    ${LIST_SELECT}
    WHERE
      t.type IN (0, 1)
      AND t.trashed = 0
      AND t.status = 0
      AND t.start = 2
      AND t.startDate IS NULL
      AND t.rt1_recurrenceRule IS NULL
      AND t.rt1_repeatingTemplate IS NULL
      AND ${PARENT_PROJECT_NOT_TRASHED}
    ORDER BY t.type ASC, t."index" ASC
  `,
  );
}

// Completed or canceled items (status IN (2,3)) with a stop date, not trashed.
// Includes todos (type=0) and projects (type=1). Sorted by completion date, newest first.
async function getLogbookTodosFromDB(dbPath: string): Promise<Todo[]> {
  return runListQuery(
    dbPath,
    `
    ${LIST_SELECT}
    WHERE
      t.type IN (0, 1)
      AND t.trashed = 0
      AND t.status IN (2, 3)
      AND t.stopDate IS NOT NULL
      AND ${PARENT_PROJECT_NOT_TRASHED}
    ORDER BY t.stopDate DESC
  `,
  );
}

// All trashed items regardless of status. Includes todos and projects.
// Sorted by most recently modified first.
async function getTrashTodosFromDB(dbPath: string): Promise<Todo[]> {
  return runListQuery(
    dbPath,
    `
    ${LIST_SELECT}
    WHERE
      t.type IN (0, 1)
      AND t.trashed = 1
    ORDER BY t.userModificationDate DESC
  `,
  );
}

export async function getListTodosFromDB(commandListName: CommandListName): Promise<Todo[]> {
  const dbPath = await getValidatedDBPath();
  switch (commandListName) {
    case 'inbox':
      return getInboxTodosFromDB(dbPath);
    case 'today':
      return getTodayTodosFromDB(dbPath);
    case 'anytime':
      return getAnytimeTodosFromDB(dbPath);
    case 'upcoming':
      return getUpcomingTodosFromDB(dbPath);
    case 'someday':
      return getSomedayTodosFromDB(dbPath);
    case 'logbook':
      return getLogbookTodosFromDB(dbPath);
    case 'trash':
      return getTrashTodosFromDB(dbPath);
    default:
      return [];
  }
}

const OPEN_ITEMS_WHERE = `
  t.type IN (0, 1)
  AND t.trashed = 0
  AND t.status = 0
  AND ${PARENT_PROJECT_NOT_TRASHED}
  ${EXCLUDE_MASTER_WHERE}`;

export type AiQuery = AiFilter & { list?: CommandListName; limit?: number };

/** Every open to-do and project, in Things' own order. Used for AI queries that are not tied to one built-in list. */
async function getOpenItemsFromDB(dbPath: string): Promise<Todo[]> {
  return runListQuery(dbPath, `${LIST_SELECT} WHERE ${OPEN_ITEMS_WHERE} ORDER BY t."index" ASC`);
}

export async function queryItemsSQL(opts: AiQuery): Promise<AiItemList> {
  const { list, limit, ...filter } = opts;
  const todos = list ? await getListTodosFromDB(list) : await getOpenItemsFromDB(await getValidatedDBPath());
  return buildAiItemList(todos, { requested: list, filter, limit });
}

export async function queryItemDetailsSQL(ids: string[]): Promise<AiItemDetails[]> {
  if (!ids.length) return [];
  const dbPath = await getValidatedDBPath();
  const inClause = ids.map((id) => `'${sqlEscape(id)}'`).join(', ');
  const todos = await runListQuery(
    dbPath,
    `${LIST_SELECT} WHERE t.uuid IN (${inClause}) AND t.type IN (0, 1) AND t.trashed = 0`,
  );
  const projectIds = todos.filter((t) => t.isProject).map((t) => t.id);
  const projectInClause = projectIds.map((id) => `'${sqlEscape(id)}'`).join(', ');
  const [checklists, headingRows, countRows] = await Promise.all([
    queryChecklistItemsBatchSQL(
      dbPath,
      todos.filter((t) => !t.isProject).map((t) => t.id),
    ),
    projectIds.length
      ? executeSQL<{ project: string; title: string }>(
          dbPath,
          `SELECT project, title FROM TMTask WHERE type = 2 AND trashed = 0 AND project IN (${projectInClause}) ORDER BY "index"`,
        )
      : Promise.resolve([]),
    projectIds.length
      ? executeSQL<{ projectId: string; openTodos: number }>(
          dbPath,
          `SELECT COALESCE(t.project, h.project) as projectId, COUNT(*) as openTodos
          FROM TMTask t
          LEFT JOIN TMTask h ON t.heading = h.uuid
          WHERE t.type = 0 AND t.trashed = 0 AND t.status = 0 ${EXCLUDE_MASTER_WHERE}
            AND COALESCE(t.project, h.project) IN (${projectInClause})
          GROUP BY projectId`,
        )
      : Promise.resolve([]),
  ]);
  return todos.map((todo) =>
    buildAiDetails(todo, {
      checklistItems: checklists[todo.id] ?? [],
      headings: headingRows.filter((h) => h.project === todo.id).map((h) => h.title),
      openTodos: countRows.find((c) => c.projectId === todo.id)?.openTodos ?? 0,
    }),
  );
}

export async function getOverviewFromDB(): Promise<AiOverview> {
  const dbPath = await getValidatedDBPath();
  type OverviewProjectRow = {
    id: string;
    name: string;
    deadline: number | null;
    startDate: number | null;
    nextInstanceStartDate: number | null;
    recurrenceRule: unknown;
    areaId: string | null;
    tags: string | null;
    openTodos: number;
  };
  const [tagRows, areaRows, projectRows] = await Promise.all([
    executeSQL<{ title: string }>(dbPath, `SELECT title FROM TMTag ORDER BY title COLLATE NOCASE`),
    executeSQL<{ id: string; name: string; tags: string | null }>(
      dbPath,
      `SELECT a.uuid as id, a.title as name, ${areaTagsSql('a')} as tags FROM TMArea a ORDER BY a."index" ASC`,
    ),
    executeSQL<OverviewProjectRow>(
      dbPath,
      `SELECT p.uuid as id, p.title as name, p.deadline, p.startDate,
        NULLIF(p.rt1_nextInstanceStartDate, ${NEXT_INSTANCE_PLACEHOLDER}) as nextInstanceStartDate,
        CAST(p.rt1_recurrenceRule AS TEXT) as recurrenceRule,
        p.area as areaId,
        ${taskTagsSql('p')} as tags,
        (SELECT COUNT(*) FROM TMTask t
          LEFT JOIN TMTask h ON t.heading = h.uuid
          WHERE t.type = 0 AND t.trashed = 0 AND t.status = 0 ${EXCLUDE_MASTER_WHERE}
            AND COALESCE(t.project, h.project) = p.uuid) as openTodos
      FROM TMTask p
      WHERE p.type = 1 AND p.trashed = 0 AND p.status = 0
      ORDER BY p."index" ASC`,
    ),
  ]);
  return buildAiOverview({
    tags: tagRows.map((t) => t.title),
    areas: areaRows.map((a) => ({ id: a.id, name: a.name, tags: a.tags ?? '' })),
    projects: projectRows.map((p) => {
      const { effectiveDeadline, effectiveStartDate } = resolveEffectiveDates(
        p.startDate ?? 0,
        p.deadline ?? 0,
        p.nextInstanceStartDate ?? 0,
        p.recurrenceRule,
      );
      return {
        id: p.id,
        name: p.name,
        areaId: p.areaId ?? undefined,
        tags: p.tags ?? '',
        dueDate: effectiveDeadline ?? '',
        activationDate: effectiveStartDate ?? '',
        openTodos: p.openTodos,
      };
    }),
  });
}

export async function getCollectionsFromDB<K extends keyof CollectionMap>(
  ...keys: K[]
): Promise<Pick<CollectionMap, K>> {
  const dbPath = await getValidatedDBPath();
  const keySet = new Set<string>(keys);
  const result: Partial<CollectionMap> = {};

  if (keySet.has('tags') || keySet.has('tagsWithHierarchy')) {
    const rows = await executeSQL<{ title: string; parentTitle: string | null }>(
      dbPath,
      `SELECT t.title, p.title as parentTitle FROM TMTag t LEFT JOIN TMTag p ON p.uuid = t.parent ORDER BY t.title COLLATE NOCASE`,
    );
    if (keySet.has('tags')) {
      result.tags = rows.map((r) => r.title);
    }
    if (keySet.has('tagsWithHierarchy')) {
      result.tagsWithHierarchy = rows.map((r) => ({ name: r.title, parent: r.parentTitle ?? null }));
    }
  }

  if (keySet.has('projects') || keySet.has('lists')) {
    const projectRows = await executeSQL<CollectionProjectRow>(
      dbPath,
      `SELECT p.uuid as id, p.title as name,
        ${STATUS_CASE('p.status')} as status,
        COALESCE(p.notes, '') as notes,
        ${taskTagsSql('p')} as tags,
        p.deadline, p.startDate,
        NULLIF(p.rt1_nextInstanceStartDate, ${NEXT_INSTANCE_PLACEHOLDER}) as nextInstanceStartDate,
        CAST(p.rt1_recurrenceRule AS TEXT) as recurrenceRule,
        a.uuid as areaId, a.title as areaName,
        ${areaTagsSql('a')} as areaTags
      FROM TMTask p
      LEFT JOIN TMArea a ON a.uuid = p.area
      WHERE p.type = 1 AND p.trashed = 0 AND p.status = 0
      ORDER BY p."index" ASC`,
    );

    result.projects = projectRows.map((p) => {
      const { effectiveDeadline, effectiveStartDate } = resolveEffectiveDates(
        p.startDate ?? 0,
        p.deadline ?? 0,
        p.nextInstanceStartDate ?? 0,
        p.recurrenceRule,
      );
      return {
        id: p.id,
        name: p.name,
        status: p.status as Project['status'],
        notes: p.notes,
        tags: p.tags ?? '',
        dueDate: effectiveDeadline ?? '',
        activationDate: effectiveStartDate ?? '',
        area: p.areaId ? { id: p.areaId, name: p.areaName ?? '', tags: p.areaTags ?? '' } : undefined,
      };
    });
  }

  if (keySet.has('areas') || keySet.has('lists')) {
    const areaRows = await executeSQL<CollectionAreaRow>(
      dbPath,
      `SELECT a.uuid as id, a.title as name,
        ${areaTagsSql('a')} as tags
      FROM TMArea a
      ORDER BY a."index" ASC`,
    );

    result.areas = areaRows.map((a) => ({ id: a.id, name: a.name, tags: a.tags ?? '' }));
  }

  if (keySet.has('lists')) {
    result.lists = organizeLists(result.projects, result.areas);
  }

  return Object.fromEntries(keys.map((key) => [key, result[key]])) as Pick<CollectionMap, K>;
}

// Read directly from Things' SQLite database — a single SQL query with JOINs
// replaces many serialized Apple Events.
export const getQuickFindDataFromDB = async (): Promise<QuickFindData> => {
  const dbPath = await getValidatedDBPath();
  type AreaRow = { id: string; name: string };
  type ProjectRow = { id: string; name: string; areaName: string | null };
  type TodoRow = { id: string; name: string; status: string; projectName: string | null; areaName: string | null };

  const [areaRows, projectRows, todoRows] = await Promise.all([
    executeSQL<AreaRow>(
      dbPath,
      `SELECT a.uuid as id, a.title as name
      FROM TMArea a`,
    ),
    executeSQL<ProjectRow>(
      dbPath,
      `SELECT p.uuid as id, p.title as name, a.title as areaName
      FROM TMTask p
      LEFT JOIN TMArea a ON a.uuid = p.area
      WHERE p.type = 1 AND p.trashed = 0 AND p.status = 0`,
    ),
    executeSQL<TodoRow>(
      dbPath,
      `SELECT t.uuid as id, t.title as name, 'open' as status,
        p.title as projectName,
        COALESCE(pa.title, da.title) as areaName
      FROM TMTask t
      LEFT JOIN TMTask p ON p.uuid = t.project
      LEFT JOIN TMArea da ON da.uuid = t.area
      LEFT JOIN TMArea pa ON pa.uuid = p.area
      WHERE t.type = 0 AND t.trashed = 0 AND t.status = 0 AND ${PARENT_PROJECT_NOT_TRASHED}`,
    ),
  ]);

  return {
    areas: areaRows,
    projects: projectRows.map((p) => ({ ...p, areaName: p.areaName ?? undefined })),
    todos: todoRows.map((t) => ({ ...t, projectName: t.projectName ?? undefined, areaName: t.areaName ?? undefined })),
  };
};
