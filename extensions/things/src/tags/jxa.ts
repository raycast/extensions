// The JXA (JavaScript for Automation) that runs inside Things, written as a normal
// TypeScript function so it is type-checked and linted. `buildScript` turns it into the
// body that `executeJxa` runs, so `jxaMain` must stay self-contained: it can't use
// imports or anything outside its own body, and it only runs inside `osascript`.
//
// Facts it relies on (probed against Things 3, 2026-12-03):
// - Top-level `toDos` and `tag.toDos` skip the Logbook, and `tag.toDos` includes descendant tags,
//   so items are found through `tagNames` across every collection, Logbook and Trash included.
// - `parentTag` can be set to another tag but never cleared (null, missing value and "" are all refused),
//   so moving a tag to the top level rebuilds it: new top-level tag, merge the old one into it, rename.

/* eslint-disable @typescript-eslint/no-explicit-any -- JXA objects are dynamic */
declare function Application(name: string): any;

export type Command =
  | { op: 'fetch' }
  | { op: 'create'; name: string; parentId: string | null }
  | { op: 'update'; id: string; name: string; parentId: string | null }
  | { op: 'delete'; id: string }
  | { op: 'merge'; sourceId: string; targetId: string };

export function jxaMain(cmd: Command, appId: string): unknown {
  const T = Application(appId);
  const collections = (): any[] => [
    T.toDos,
    T.projects,
    T.areas,
    T.lists.byId('TMLogbookListSource').toDos,
    T.lists.byId('TMTrashListSource').toDos,
  ];
  const split = (s: string) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);

  const parentIdOf = (tag: any): string | null => {
    try {
      const p = tag.parentTag();
      return p ? p.id() : null;
    } catch {
      return null;
    }
  };

  // Replace tag name `from` with `to` on every item.
  function retag(from: string, to: string) {
    const done = new Set<string>();
    for (const c of collections()) {
      const ids: string[] = c.id();
      const names: string[] = c.tagNames();
      ids.forEach((id, i) => {
        const list = split(names[i]);
        if (done.has(id) || !list.includes(from)) return;
        done.add(id);
        c.byId(id).tagNames = [...new Set(list.map((n) => (n === from ? to : n)))].join(', ');
      });
    }
  }

  function childIds(id: string): string[] {
    const parents: (string | null)[] = T.tags.parentTag.id();
    return T.tags.id().filter((_: string, i: number) => parents[i] === id);
  }

  // Items and children of `srcId` move to `dstId`, then `srcId` is deleted.
  // Items are retagged before the delete, so a failure part-way never strips a tag from an item.
  function mergeInto(srcId: string, dstId: string) {
    const src = T.tags.byId(srcId);
    const dst = T.tags.byId(dstId);
    retag(src.name(), dst.name());
    for (const id of childIds(srcId)) T.tags.byId(id).parentTag = dst;
    T.delete(src);
  }

  // Deletes the tag and all its descendants, deepest first.
  function deleteTree(id: string) {
    for (const child of childIds(id)) deleteTree(child);
    T.delete(T.tags.byId(id));
  }

  function makeTag(name: string, parentId: string | null): string {
    T.tags.push(T.Tag({ name }));
    const id: string = T.tags.byName(name).id();
    if (parentId) T.tags.byId(id).parentTag = T.tags.byId(parentId);
    return id;
  }

  function moveToTop(id: string) {
    const old = T.tags.byId(id);
    const name: string = old.name();
    const shortcut = old.keyboardShortcut();
    const fresh = makeTag(`${name} (moving ${Date.now()})`, null);
    mergeInto(id, fresh);
    T.tags.byId(fresh).name = name;
    if (shortcut) T.tags.byId(fresh).keyboardShortcut = shortcut;
  }

  switch (cmd.op) {
    case 'fetch':
      return {
        tags: { ids: T.tags.id(), names: T.tags.name(), parentIds: T.tags.parentTag.id() },
        items: collections().map((c) => ({ ids: c.id(), tagNames: c.tagNames() })),
      };
    case 'create':
      return makeTag(cmd.name, cmd.parentId);
    case 'update': {
      // Rename first: moveToTop carries the current name over to the rebuilt tag.
      const tag = T.tags.byId(cmd.id);
      if (tag.name() !== cmd.name) tag.name = cmd.name;
      const current = parentIdOf(tag);
      if (cmd.parentId && cmd.parentId !== current) tag.parentTag = T.tags.byId(cmd.parentId);
      if (!cmd.parentId && current) moveToTop(cmd.id);
      return null;
    }
    case 'delete':
      deleteTree(cmd.id);
      return null;
    case 'merge':
      mergeInto(cmd.sourceId, cmd.targetId);
      return null;
  }
}

// Body for `executeJxa` in `api-jxa.ts` (it wraps this in `JSON.stringify((function(){ … })())`).
// The command and app identifier go in as JSON literals, which are valid JavaScript, so names need no escaping.
// `appId` is the bundle identifier of the Things app chosen in the extension preferences (Things or Things Beta).
export function buildScript(cmd: Command, appId: string): string {
  return `return (${jxaMain.toString()})(${JSON.stringify(cmd)}, ${JSON.stringify(appId)}) ?? null;`;
}
