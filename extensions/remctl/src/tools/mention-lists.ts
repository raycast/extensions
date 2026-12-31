import { Icon } from "@raycast/api";
import { cachedSnapshot, fetchSnapshot } from "../lib/store";

/** Every list for the AI Chat `@` menu; Raycast filters this fixed set as the user types. */
export default async function tool() {
  const snapshot = cachedSnapshot() ?? (await fetchSnapshot());
  return snapshot.lists
    .filter((list) => !list.isGroup)
    .map((list) => ({
      title: list.title,
      uri: `remctl://list/${list.id}`,
      description: `${list.count ?? 0} reminders`,
      icon: list.badge?.emoji ?? Icon.BulletPoints,
    }));
}
