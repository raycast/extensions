import { statusOrder } from "./constants";
import { GroupItem } from "./interface";

export interface Section<T> {
  id: string;
  // Items that aren't in a group have no title
  title?: string;
  items: T[];
}

// Splits items into the ungrouped ones first, then one section per group in the order the API returns the groups
export function groupItems<T>(
  items: T[],
  getGroupId: (item: T) => string | number | null | undefined,
  groups: GroupItem[] = [],
) {
  const itemsByGroup = new Map<string, T[]>();

  for (const item of items) {
    const groupId = String(getGroupId(item) ?? "");
    itemsByGroup.set(groupId, [...(itemsByGroup.get(groupId) ?? []), item]);
  }

  const sections: Section<T>[] = [];
  const ungrouped = itemsByGroup.get("");
  if (ungrouped) sections.push({ id: "ungrouped", items: ungrouped });
  itemsByGroup.delete("");

  for (const group of groups) {
    const groupItems = itemsByGroup.get(String(group.id));
    if (!groupItems) continue;

    sections.push({ id: String(group.id), title: group.attributes.name, items: groupItems });
    itemsByGroup.delete(String(group.id));
  }

  // Groups we couldn't load a name for
  for (const [groupId, groupItems] of itemsByGroup) {
    sections.push({ id: groupId, title: `Group ${groupId}`, items: groupItems });
  }

  return sections;
}

export function sortByStatus<T>(items: T[], getStatus: (item: T) => string, getName: (item: T) => string) {
  const rank = (item: T) => {
    const index = statusOrder.indexOf(getStatus(item));
    return index === -1 ? statusOrder.length : index;
  };

  return [...items].sort((a, b) => rank(a) - rank(b) || getName(a).localeCompare(getName(b)));
}
