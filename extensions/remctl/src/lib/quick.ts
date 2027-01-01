import { getPreferenceValues } from "@raycast/api";
import { addArgs, type ReminderFields } from "./argv";
import { remctl } from "./remctl";
import { cachedSnapshot, mutate, refreshMenuBar } from "./store";
import type { Priority } from "./types";

const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();

/**
 * Quick-add syntax: `#tag` adds a tag, `!`, `!!`, `!!!` (or !low, !med, !high)
 * set priority, and `@List` picks a list by a unique prefix of its name.
 */
export function parseQuickAdd(input: string): ReminderFields & { title: string } {
  const tags: string[] = [];
  let priority: Priority | undefined;
  let list: string | undefined;
  let listId: number | undefined;
  const lists = (cachedSnapshot()?.lists ?? []).filter((item) => !item.isGroup);
  const words = input.split(/\s+/).filter((word) => {
    if (/^#[\p{L}\p{N}_-]+$/u.test(word)) {
      tags.push(word.slice(1));
      return false;
    }
    const bang = word.match(/^!(!!?|1|2|3|high|med|medium|low)?$/i);
    if (bang) {
      const value = (bang[1] ?? "").toLowerCase();
      priority = ["!!", "1", "high"].includes(value)
        ? "high"
        : ["!", "2", "med", "medium"].includes(value)
          ? "medium"
          : "low";
      return false;
    }
    if (/^@\S+$/.test(word)) {
      const wanted = fold(word.slice(1));
      const exact = lists.filter((item) => fold(item.title) === wanted);
      const prefixed = lists.filter((item) => fold(item.title).startsWith(wanted));
      const match = exact.length === 1 ? exact[0] : prefixed.length === 1 ? prefixed[0] : undefined;
      if (match) listId = match.id;
      else list = word.slice(1);
      return false;
    }
    return true;
  });
  const defaultList = getPreferenceValues<Preferences>().defaultList?.trim();
  return {
    title: words.join(" ").trim(),
    tags: tags.length ? tags : undefined,
    priority,
    listId,
    list: listId === undefined ? (list ?? (defaultList || undefined)) : undefined,
  };
}

export type AddResult = {
  status: string;
  numericId?: number;
  title?: string;
  resolvedList?: { title?: string; id?: number };
  warnings?: string[];
};

export async function quickAdd(fields: ReminderFields & { title: string }) {
  const result = await mutate(() => remctl<AddResult>(addArgs(fields)));
  refreshMenuBar();
  return result;
}
