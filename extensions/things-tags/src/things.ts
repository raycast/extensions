import { runAppleScript } from "@raycast/utils";
import { countUsage, itemTagLists, type Tag } from "./tags";

type RawSnapshot = {
  tags: { ids: string[]; names: string[]; parentIds: (string | null)[] };
  items: { ids: string[]; tagNames: string[] }[];
};

// Shared JXA helpers, prepended to every script.
// Facts these rely on (probed against Things 3, 2026-12-03):
// - Top-level `toDos` and `tag.toDos` skip the Logbook, and `tag.toDos` includes descendant tags,
//   so items are found through `tagNames` across every collection, Logbook and Trash included.
// - `parentTag` can be set to another tag but never cleared (null, missing value and "" are all refused),
//   so moving a tag to the top level rebuilds it: new top-level tag, merge the old one into it, rename.
const PRELUDE = `
const T = Application("Things3");
const collections = () => [
  T.toDos, T.projects, T.areas,
  T.lists.byId("TMLogbookListSource").toDos, T.lists.byId("TMTrashListSource").toDos,
];
const parentIdOf = (tag) => {
  try {
    const p = tag.parentTag();
    return p ? p.id() : null;
  } catch (e) {
    return null;
  }
};
const split = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);

// Replace tag name \`from\` with \`to\` on every item. Returns how many items changed.
function retag(from, to) {
  const done = new Set();
  for (const c of collections()) {
    const ids = c.id();
    const names = c.tagNames();
    ids.forEach((id, i) => {
      const list = split(names[i]);
      if (done.has(id) || !list.includes(from)) return;
      done.add(id);
      c.byId(id).tagNames = [...new Set(list.map((n) => (n === from ? to : n)))].join(", ");
    });
  }
  return done.size;
}

function childIds(id) {
  const parents = T.tags.parentTag.id();
  return T.tags.id().filter((_, i) => parents[i] === id);
}

// Items and children of \`srcId\` move to \`dstId\`, then \`srcId\` is deleted.
// Items are retagged before the delete, so a failure part-way never strips a tag from an item.
function mergeInto(srcId, dstId) {
  const src = T.tags.byId(srcId);
  const dst = T.tags.byId(dstId);
  retag(src.name(), dst.name());
  for (const id of childIds(srcId)) T.tags.byId(id).parentTag = dst;
  T.delete(src);
}

// Deletes the tag and all its descendants, deepest first.
function deleteTree(id) {
  for (const child of childIds(id)) deleteTree(child);
  T.delete(T.tags.byId(id));
}

function makeTag(name, parentId) {
  T.tags.push(T.Tag({ name }));
  const id = T.tags.byName(name).id();
  if (parentId) T.tags.byId(id).parentTag = T.tags.byId(parentId);
  return id;
}

function moveToTop(id) {
  const old = T.tags.byId(id);
  const name = old.name();
  const shortcut = old.keyboardShortcut();
  const fresh = makeTag(name + " (moving " + Date.now() + ")", null);
  mergeInto(id, fresh);
  T.tags.byId(fresh).name = name;
  if (shortcut) T.tags.byId(fresh).keyboardShortcut = shortcut;
  return fresh;
}
`;

// Arguments go in as a JSON literal, which is valid JavaScript, so names need no escaping.
async function jxa<T>(body: string, args: unknown = null): Promise<T> {
  const script = `${PRELUDE}\nconst args = ${JSON.stringify(args)};\nJSON.stringify((() => { ${body} })() ?? null);`;
  return JSON.parse(await runAppleScript(script, { language: "JavaScript", timeout: 60_000 }));
}

export type Snapshot = { tags: Tag[]; items: string[][] };

export async function fetchTags(): Promise<Snapshot> {
  const raw = await jxa<RawSnapshot>(`
    return {
      tags: { ids: T.tags.id(), names: T.tags.name(), parentIds: T.tags.parentTag.id() },
      items: collections().map((c) => ({ ids: c.id(), tagNames: c.tagNames() })),
    };
  `);
  const items = itemTagLists(raw.items);
  const counts = countUsage(items);
  const { ids, names, parentIds } = raw.tags;
  const tags = ids.map((id, order) => ({
    id,
    name: names[order],
    parentId: parentIds[order] ?? null,
    count: counts.get(names[order]) ?? 0,
    order,
  }));
  return { tags, items };
}

export const createTag = (name: string, parentId: string | null) =>
  jxa<string>(`return makeTag(args.name, args.parentId);`, { name, parentId });

// Rename first: moveToTop carries the current name over to the rebuilt tag.
export const updateTag = (id: string, name: string, parentId: string | null) =>
  jxa<void>(
    `
    const tag = T.tags.byId(args.id);
    if (tag.name() !== args.name) tag.name = args.name;
    const current = parentIdOf(tag);
    if (args.parentId && args.parentId !== current) tag.parentTag = T.tags.byId(args.parentId);
    if (!args.parentId && current) moveToTop(args.id);
    `,
    { id, name, parentId },
  );

export const deleteTagTree = (id: string) => jxa<void>(`deleteTree(args.id);`, { id });

export const mergeTag = (sourceId: string, targetId: string) =>
  jxa<void>(`mergeInto(args.sourceId, args.targetId);`, { sourceId, targetId });
