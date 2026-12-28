import { call } from "./lib";

type Common = { id: string; closedAt: number; profile: string };
export type ClosedItem = Common &
  (
    | { kind: "tab"; url: string; title: string; group: string | null }
    | { kind: "group"; name: string; tabs: number }
    | { kind: "window"; tabs: number; groups: number }
  );
/** `window` is the open window whose History menu lists the item, and where it is reopened. */
export type ClosedEntry = { item: ClosedItem; window?: string };

type Win = { id: string; kind?: string; focused?: boolean; profile: string };

/**
 * Recently closed tabs, groups and windows, newest first. `closed.list` answers for one window's
 * profile, so it is asked once for each profile that has a window open.
 */
export async function closedEntries(): Promise<ClosedEntry[]> {
  const w = await call<Win[] | { windows: Win[] }>("windows");
  const windows = Array.isArray(w) ? w : w.windows;
  const byProfile = new Map<string, string>();
  for (const win of [...windows.filter((x) => x.focused), ...windows.filter((x) => !x.focused)])
    if (!byProfile.has(win.profile)) byProfile.set(win.profile, win.id);

  const targets: (string | undefined)[] = byProfile.size > 0 ? [...byProfile.values()] : [undefined];
  const lists = await Promise.all(
    targets.map(async (window) =>
      (await call<ClosedItem[]>("closed.list", window ? { window } : {})).map((item) => ({ item, window })),
    ),
  );
  const seen = new Set<string>();
  return lists
    .flat()
    .filter(({ item }) => !seen.has(item.id) && seen.add(item.id))
    .sort((a, b) => b.item.closedAt - a.item.closedAt);
}

export function reopen({ item, window }: ClosedEntry) {
  return call<{ tabs: unknown[] }>("closed.restore", { id: item.id, ...(window ? { window } : {}) });
}
