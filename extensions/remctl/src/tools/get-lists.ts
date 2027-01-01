import { freshSnapshot } from "../lib/tools";

/**
 * Read every Reminders list with its numeric id, active count, color, icon, and sections,
 * plus list groups and smart lists. Use the ids with other tools when names are ambiguous.
 */
export default async function tool() {
  const snapshot = await freshSnapshot();
  return {
    lists: snapshot.lists.map((list) => ({
      id: list.id,
      name: list.title,
      activeReminders: list.count ?? 0,
      isGroup: list.isGroup || undefined,
      group: list.group,
      color: list.color?.name === "custom" ? list.color.hex : list.color?.name,
      emoji: list.badge?.emoji,
      symbol: list.badge?.symbol,
      groceries: list.isGroceries || undefined,
      shared: list.sharingStatus ? true : undefined,
      pinned: list.pinned || undefined,
      sections: snapshot.sections.filter((section) => section.listId === list.id).map((section) => section.title),
    })),
    smartLists: snapshot.smartLists.map((smart) => ({
      id: smart.id,
      name: smart.name,
      kind: smart.kind,
      pinned: smart.pinned || undefined,
      filter: smart.kind === "custom" ? smart.filter : undefined,
    })),
    counts: snapshot.counts,
  };
}
