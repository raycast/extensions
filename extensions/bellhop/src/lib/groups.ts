import { randomUUID } from "node:crypto";
import { identifierKey, normalizeIdentifiers } from "./identifiers.ts";
import type { Rule } from "./rules.ts";

/**
 * A stable group ID, editable name and exact member identifiers. Display order does not
 * define membership.
 */
export interface AppGroup {
  id: string;
  name: string;
  apps: string[];
}
/** Versioned local document. At most one existing group may be the favorite. */
export interface GroupBook {
  version: 1;
  groups: AppGroup[];
  favoriteId?: string;
}
/** The group as presented and the eligible members targeted by the clear action. */
export interface GroupReview {
  group: AppGroup;
  approved: string[];
}
/**
 * Changes are expressed against the prior group so a stale editor cannot overwrite a
 * newer membership.
 */
export type GroupEdit =
  | { kind: "save"; group?: AppGroup; name: string; apps: string[] }
  | { kind: "favorite"; group: AppGroup; enabled: boolean }
  | { kind: "delete"; group: AppGroup };

/**
 * Trim and normalize group names before checking uniqueness. Control characters are
 * invalid.
 */
function nameOf(value: unknown): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error("Give your group a name.");
  const name = value.trim().normalize("NFC");
  if (normalizeIdentifiers([name])[0] !== name)
    throw new Error("Use a single line for your group name.");
  return name;
}

/**
 * Reject empty lists, duplicates and malformed identifiers instead of silently dropping
 * them from a saved group.
 */
function members(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length)
    throw new Error("Choose at least one app.");
  const ids = normalizeIdentifiers(value);
  if (ids.length !== value.length || ids.some((id, i) => id !== value[i]))
    throw new Error("Check the list of selected apps.");
  return ids;
}

/** Signal that a malformed stored document prevents safe group targeting. */
function damaged(): never {
  throw new Error("Cannot read Notification Groups. No groups were changed.");
}

/**
 * Validate the collection, every member and the favorite reference as a unit. Only a
 * missing key is a new installation.
 */
export function readGroups(raw: string | undefined): GroupBook {
  if (raw === undefined) return { version: 1, groups: [] };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return damaged();
  }
  if (
    !value ||
    typeof value !== "object" ||
    !("version" in value) ||
    value.version !== 1 ||
    !("groups" in value) ||
    !Array.isArray(value.groups)
  )
    return damaged();
  const groups: AppGroup[] = [];
  const ids = new Set<string>(),
    names = new Set<string>();
  for (const g of value.groups as unknown[]) {
    if (
      !g ||
      typeof g !== "object" ||
      !("name" in g) ||
      !("id" in g) ||
      !("apps" in g) ||
      typeof g.id !== "string" ||
      !g.id ||
      ids.has(g.id)
    )
      return damaged();
    const name = nameOf(g.name);
    if (name !== g.name || names.has(identifierKey(name))) return damaged();
    const apps = members(g.apps);
    ids.add(g.id);
    names.add(identifierKey(name));
    groups.push({ id: g.id, name, apps });
  }
  const favoriteId = "favoriteId" in value ? value.favoriteId : undefined;
  if (
    favoriteId !== undefined &&
    (typeof favoriteId !== "string" || !ids.has(favoriteId))
  )
    return damaged();
  return { version: 1, groups, favoriteId };
}

/**
 * Compare the displayed snapshot against the locked book before applying an edit or a
 * reviewed clear.
 */
function checkedGroup(book: GroupBook, prior: AppGroup): AppGroup {
  const group = book.groups.find((item) => item.id === prior.id);
  if (
    !group ||
    group.name !== prior.name ||
    group.apps.length !== prior.apps.length ||
    group.apps.some((id, i) => id !== prior.apps[i])
  ) {
    throw new Error("This group changed. Refresh and review it again.");
  }
  return group;
}

/**
 * Return a new book without side effects. Renames keep the ID, and deletions never
 * promote a different favorite.
 */
export function editGroups(book: GroupBook, edit: GroupEdit): GroupBook {
  if (edit.group) checkedGroup(book, edit.group);
  if (edit.kind === "favorite")
    return {
      ...book,
      favoriteId: edit.enabled
        ? edit.group.id
        : book.favoriteId === edit.group.id
          ? undefined
          : book.favoriteId,
    };
  if (edit.kind === "delete")
    return {
      ...book,
      groups: book.groups.filter((g) => g.id !== edit.group.id),
      favoriteId:
        edit.group.id === book.favoriteId ? undefined : book.favoriteId,
    };
  const name = nameOf(edit.name);
  if (
    book.groups.some(
      (g) =>
        g.id !== edit.group?.id &&
        identifierKey(name) === identifierKey(g.name),
    )
  ) {
    throw new Error("There is already a group with that name.");
  }
  const item = {
    id: edit.group?.id ?? randomUUID(),
    name,
    apps: members(edit.apps),
  };
  return {
    ...book,
    groups: edit.group
      ? book.groups.map((g) => (g.id === item.id ? item : g))
      : [...book.groups, item],
  };
}

/** Resolve under the mutation lock. A review can only narrow the list,
 * including when protection changes between the preview and execution. */
export function groupScope(
  book: GroupBook,
  rules: Rule[],
  review?: GroupReview,
): string[] {
  const group = review
    ? checkedGroup(book, review.group)
    : book.groups.find((g) => g.id === book.favoriteId);
  if (!group)
    throw new Error("Choose a favorite in Notification Groups first.");
  const protectedApps = new Set(
    rules.map((rule) => identifierKey(rule.identifier)),
  );
  const approved = review
    ? new Set(review.approved.map(identifierKey))
    : undefined;
  return group.apps.filter(
    (id) =>
      !protectedApps.has(identifierKey(id)) &&
      (!approved || approved.has(identifierKey(id))),
  );
}
