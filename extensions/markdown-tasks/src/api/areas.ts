import path from "path";
import { toList } from "./frontmatter";

/**
 * Areas group projects and loose tasks, like Things' areas (Work, Personal).
 * A note joins one with an `area: Work` frontmatter property. Tasks with no project live in the
 * area's own note, marked `type: area`, which is created when the first one is added.
 */
export interface Area {
  name: string;
  /** Case-insensitive identity: `work` and `Work` are one area */
  key: string;
  /** The area's note for loose tasks, relative to the tasks folder; it may not exist yet */
  relativePath: string;
}

/** Where a note, and so every task in it, belongs. */
export interface NotePlace {
  area?: string;
  /** True for an area's own note: its tasks are loose tasks in the area */
  areaNote?: boolean;
}

export interface AreaQuery {
  property: string;
  value: string;
  /** Frontmatter key naming a note's area; "area" when unset */
  areaProperty?: string;
  /** The inbox note, which never has an area */
  inbox?: string;
}

export function areaKey(name: string): string {
  return name.trim().toLowerCase();
}

/** Value of the project property that marks an area's note; differs only when projects themselves use "area". */
export function areaMarker(query: AreaQuery): string {
  return areaKey(query.value) === "area" ? "area-note" : "area";
}

/** Reads an area name from frontmatter: plain text, a [[wikilink]], or the first entry of a list. */
export function parseAreaName(value: unknown): string | undefined {
  // An unquoted [[Work]] is a nested list in YAML.
  const first = Array.isArray(value) ? value.flat(Infinity)[0] : value;
  if (typeof first !== "string" && typeof first !== "number") return undefined;
  const text = String(first).trim();
  const link = text.match(/^\[\[([^\]|#]+)[^\]]*\]\]$/);
  const name = link ? path.posix.basename(link[1].trim()).replace(/\.md$/i, "") : text;
  return name.trim() || undefined;
}

/** The area a note belongs to, from its parsed frontmatter. */
export function placeOf(
  frontmatter: Record<string, unknown> | undefined,
  relativePath: string,
  query: AreaQuery
): NotePlace {
  if (!frontmatter || typeof frontmatter !== "object") return {};
  if (query.inbox && path.normalize(relativePath) === path.normalize(query.inbox)) return {};
  const kinds = toList(frontmatter[query.property]).map((v) => areaKey(v).replace(/^#/, ""));
  const named = parseAreaName(frontmatter[query.areaProperty || "area"]);
  if (kinds.includes(areaMarker(query)) && !kinds.includes(areaKey(query.value))) {
    return { area: named ?? path.basename(relativePath, path.extname(relativePath)), areaNote: true };
  }
  return named ? { area: named } : {};
}

/** The known area with this name, or a new one whose note would go in `folder`. */
export function areaFor(name: string, areas: Area[], folder: string): Area {
  const clean = name.trim();
  if (!clean) throw new Error("Enter an area name.");
  const known = areas.find((a) => a.key === areaKey(clean));
  if (known) return known;
  const file = clean.replace(/[/\\:*?"<>|#^[\]]/g, "-").replace(/^\.+/, "") || "Area";
  return { name: clean, key: areaKey(clean), relativePath: path.normalize(path.join(folder.trim(), `${file}.md`)) };
}

/** Every area named by `notes`, by name. An area's own note decides its path and spelling. */
export function buildAreas(notes: (NotePlace & { relativePath: string })[], folder: string): Area[] {
  const areas: Area[] = [];
  const ordered = [...notes].sort(
    (a, b) => Number(!!b.areaNote) - Number(!!a.areaNote) || a.relativePath.localeCompare(b.relativePath)
  );
  for (const { area, areaNote, relativePath } of ordered) {
    if (!area || areas.some((a) => a.key === areaKey(area))) continue;
    areas.push(areaNote ? { name: area, key: areaKey(area), relativePath } : areaFor(area, [], folder));
  }
  return areas.sort((a, b) => a.name.localeCompare(b.name));
}

/** Items with each area spelled as in `areas`, so `work` and `Work` read the same everywhere. */
export function withAreaNames<T extends { area?: string }>(items: T[], areas: Area[]): T[] {
  return items.map((i) => {
    const name = i.area && areas.find((a) => inArea(i, a.key))?.name;
    return name && name !== i.area ? { ...i, area: name } : i;
  });
}

/* ---------- filters ---------- */

const AREA_PREFIX = "area:";

/** Picker value for an area, distinct from the note paths used for projects. */
export function areaValue(key: string): string {
  return AREA_PREFIX + key;
}

/** The area key in a picker value, or undefined when it isn't an area. */
export function areaFromValue(value: string | undefined): string | undefined {
  return value?.startsWith(AREA_PREFIX) ? value.slice(AREA_PREFIX.length) : undefined;
}

export function inArea(item: { area?: string }, key: string): boolean {
  return item.area !== undefined && areaKey(item.area) === key;
}

/** Whether a task passes a picker value: an area, or the path of a project or inbox note. */
export function matchesPlace(task: { area?: string; relativePath: string }, value: string | undefined): boolean {
  if (!value) return true;
  const key = areaFromValue(value);
  return key === undefined ? task.relativePath === value : inArea(task, key);
}

/* ---------- grouping ---------- */

/** Projects split for pickers: those without an area first, then one group per area, order kept inside each. */
export function groupByArea<T extends { area?: string }>(items: T[], areas: Area[]): { area?: Area; items: T[] }[] {
  const known = new Set(areas.map((a) => a.key));
  return [
    { items: items.filter((i) => !i.area || !known.has(areaKey(i.area))) },
    ...areas.map((area) => ({ area, items: items.filter((i) => inArea(i, area.key)) })),
  ];
}

export interface PlaceGroup<T> {
  key: string;
  /** "Work / Website" for a project in an area, "Work" for the area's loose tasks, else the note's name */
  title: string;
  isInbox: boolean;
  tasks: T[];
}

/**
 * Groups tasks as Things does: Inbox, notes without an area, then each area's loose tasks
 * followed by its projects. Task order inside a group is kept.
 */
export function groupByPlace<T extends NotePlace & { relativePath: string; note: string }>(
  tasks: T[],
  inbox: string,
  areas: Area[]
): PlaceGroup<T>[] {
  const nameOf = (t: T) => (t.area ? areas.find((a) => inArea(t, a.key))?.name ?? t.area : "");
  const groups = new Map<string, PlaceGroup<T> & { sort: [number, string, number, string] }>();
  for (const t of tasks) {
    const isInbox = t.relativePath === inbox;
    const area = nameOf(t);
    const loose = !!area && !!t.areaNote;
    const key = loose ? areaValue(areaKey(area)) : t.relativePath;
    const group = groups.get(key);
    if (group) {
      group.tasks.push(t);
      continue;
    }
    groups.set(key, {
      key,
      title: loose ? area : area ? `${area} / ${t.note}` : t.note,
      isInbox,
      tasks: [t],
      sort: [isInbox ? 0 : area ? 2 : 1, area, loose ? 0 : 1, t.note],
    });
  }
  return [...groups.values()]
    .sort(
      ({ sort: a, key: ka }, { sort: b, key: kb }) =>
        a[0] - b[0] || a[1].localeCompare(b[1]) || a[2] - b[2] || a[3].localeCompare(b[3]) || ka.localeCompare(kb)
    )
    .map(({ key, title, isInbox, tasks }) => ({ key, title, isInbox, tasks }));
}
