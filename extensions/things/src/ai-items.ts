import dayjs from 'dayjs';

import type {
  AiChecklistItem,
  AiItem,
  AiItemDetails,
  AiItemList,
  AiList,
  AiOverview,
  AiOverviewProject,
  CommandListName,
  Todo,
} from './types';

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;

export type AiFilter = {
  projectId?: string;
  areaId?: string;
  tag?: string;
  query?: string;
  /** Keep only items whose deadline is on or before this date (YYYY-MM-DD). */
  deadlineBefore?: string;
  /** Keep only items completed or canceled on or after this date (YYYY-MM-DD). */
  completedAfter?: string;
};

const REQUESTED_LABEL: Partial<Record<CommandListName, AiList>> = {
  inbox: 'Inbox',
  upcoming: 'Upcoming',
  someday: 'Someday',
  logbook: 'Logbook',
  trash: 'Trash',
};

export function todayString(): string {
  return dayjs().format('YYYY-MM-DD');
}

/** Lowercase and strip accents so that "árvíztűrő" matches "ARVIZTURO". */
export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function splitTags(tags: string | undefined | null): string[] {
  return tags ? tags.split(', ').filter(Boolean) : [];
}

/** Work out which Things list an item currently shows up in. */
export function classifyList(todo: Todo, requested: CommandListName | undefined, today: string): AiList | undefined {
  const fixed = requested && REQUESTED_LABEL[requested];
  if (fixed) return fixed;
  if (todo.status !== 'open') return 'Logbook';
  const start = todo.startKind;
  // Apple Events do not expose the start kind; fall back to the list the items were read from.
  if (start === undefined) return requested === 'today' ? 'Today' : requested === 'anytime' ? 'Anytime' : undefined;
  if (start === 0) return 'Inbox';
  if (todo.activationDate && todo.activationDate <= today) {
    return todo.startBucket === 1 ? 'This Evening' : 'Today';
  }
  if (start === 1) return 'Anytime';
  return todo.activationDate || todo.isRecurring ? 'Upcoming' : 'Someday';
}

export function todoToAiItem(todo: Todo, requested: CommandListName | undefined, today: string): AiItem {
  const tags = splitTags(todo.tags);
  const area = todo.area ?? todo.project?.area;
  const total = todo.checklistTotal ?? 0;
  const item: AiItem = {
    id: todo.id,
    type: todo.isProject ? 'project' : 'to-do',
    title: todo.name,
    status: todo.status === 'open' ? undefined : todo.status,
    list: classifyList(todo, requested, today),
    when: todo.activationDate || undefined,
    deadline: todo.dueDate || undefined,
    overdue: todo.status === 'open' && todo.dueDate && todo.dueDate < today ? true : undefined,
    repeats: todo.repeats,
    completedAt: todo.status === 'open' ? undefined : todo.completionDate,
    tags: tags.length ? tags : undefined,
    project: todo.project ? { id: todo.project.id, name: todo.project.name } : undefined,
    heading: todo.headingName,
    area: area ? { id: area.id, name: area.name } : undefined,
    hasNotes: todo.notes ? true : undefined,
    checklist: total > 0 ? `${total - (todo.checklistOpen ?? 0)}/${total}` : undefined,
  };
  return item;
}

function matchesFilter(todo: Todo, filter: AiFilter): boolean {
  if (filter.projectId && todo.project?.id !== filter.projectId) return false;
  if (filter.areaId) {
    const area = todo.area ?? todo.project?.area;
    if (area?.id !== filter.areaId) return false;
  }
  if (filter.tag) {
    const wanted = normalizeText(filter.tag.trim());
    if (!splitTags(todo.tags).some((t) => normalizeText(t) === wanted)) return false;
  }
  if (filter.deadlineBefore && !(todo.dueDate && todo.dueDate <= filter.deadlineBefore)) return false;
  if (filter.completedAfter && !(todo.completionDate && todo.completionDate >= filter.completedAfter)) return false;
  if (filter.query) {
    const haystack = normalizeText(
      [
        todo.name,
        todo.notes,
        todo.tags,
        todo.project?.name,
        (todo.area ?? todo.project?.area)?.name,
        todo.headingName,
      ].join(' '),
    );
    const words = normalizeText(filter.query).split(/\s+/).filter(Boolean);
    if (!words.every((w) => haystack.includes(w))) return false;
  }
  return true;
}

/** Filter, de-duplicate repeating series, count and limit. */
export function buildAiItemList(
  todos: Todo[],
  opts: { requested?: CommandListName; filter?: AiFilter; limit?: number },
): AiItemList {
  const today = todayString();
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  const matching = todos.filter((t) => !t.isMasterWithOpenInstance && matchesFilter(t, opts.filter ?? {}));
  return {
    total: matching.length,
    items: matching.slice(0, limit).map((t) => todoToAiItem(t, opts.requested, today)),
  };
}

export function buildAiDetails(
  todo: Todo,
  extra: { checklistItems?: AiChecklistItem[]; headings?: string[]; openTodos?: number },
): AiItemDetails {
  const details: AiItemDetails = { ...todoToAiItem(todo, undefined, todayString()) };
  if (todo.notes) details.notes = todo.notes;
  if (todo.isProject) {
    details.headings = extra.headings;
    details.openTodos = extra.openTodos;
  } else if (extra.checklistItems?.length) {
    details.checklistItems = extra.checklistItems;
  }
  return details;
}

/** Group open projects under their areas. Empty fields are omitted. */
export function buildAiOverview(input: {
  tags: string[];
  areas: { id: string; name: string; tags?: string }[];
  projects: {
    id: string;
    name: string;
    areaId?: string;
    tags?: string;
    dueDate?: string;
    activationDate?: string;
    openTodos?: number;
  }[];
}): AiOverview {
  const toProject = (p: (typeof input.projects)[number]): AiOverviewProject => {
    const tags = splitTags(p.tags);
    return {
      id: p.id,
      name: p.name,
      when: p.activationDate || undefined,
      deadline: p.dueDate || undefined,
      tags: tags.length ? tags : undefined,
      openTodos: p.openTodos,
    };
  };
  const areaIds = new Set(input.areas.map((a) => a.id));
  return {
    areas: input.areas.map((a) => {
      const tags = splitTags(a.tags);
      return {
        id: a.id,
        name: a.name,
        tags: tags.length ? tags : undefined,
        projects: input.projects.filter((p) => p.areaId === a.id).map(toProject),
      };
    }),
    projects: input.projects.filter((p) => !p.areaId || !areaIds.has(p.areaId)).map(toProject),
    tags: input.tags,
  };
}
