import { type Keyboard, showToast, Toast } from "@raycast/api";
import { KEYS, newId, savedList, useStored, type SavedItem, type SavedKind } from "./storage";

export const SAVED_KIND_LABEL: Record<SavedKind, string> = {
  note: "Note",
  compliment: "Compliment",
  reflection: "Reflection",
  question: "Question",
};

export type NewSaved = Omit<SavedItem, "id" | "savedAt">;

/** What Paste and Copy send. A reflection keeps its question so it still reads right in another app. */
export function savedText(item: Pick<SavedItem, "kind" | "text" | "question">): string {
  return item.kind === "reflection" && item.question ? `${item.question}\n\n${item.text}` : item.text;
}

/** Compliments and questions are the same item when they share a source; notes and reflections when the words match. */
export function sameSaved(a: NewSaved, b: NewSaved): boolean {
  if (a.kind !== b.kind) return false;
  if (a.sourceId && b.sourceId && (a.kind === "compliment" || a.kind === "question")) return a.sourceId === b.sourceId;
  return a.text === b.text && (a.to ?? "") === (b.to ?? "") && (a.question ?? "") === (b.question ?? "");
}

/** Puts the item first, unless the same thing is already saved. */
export function addSaved(list: readonly SavedItem[], item: NewSaved, now: Date = new Date()): SavedItem[] {
  if (list.some((saved) => sameSaved(saved, item))) return [...list];
  return [{ ...item, id: newId("saved"), savedAt: now.toISOString() }, ...list];
}

/** Puts removed items back, skipping any that were saved again in the meantime. */
export function putBack(list: readonly SavedItem[], removed: readonly SavedItem[]): SavedItem[] {
  return [...removed.filter((r) => !list.some((s) => s.id === r.id || sameSaved(s, r))), ...list];
}

export function newestFirst(list: readonly SavedItem[]): SavedItem[] {
  return [...list].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

/** Escapes the user's words so a stray * or # shows as typed instead of turning into formatting. */
export function markdownText(text: string): string {
  return text
    .replace(/^[ \t]+/gm, "")
    .replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&")
    .replace(/\r?\n/g, "  \n");
}

export function savedMarkdown(item: SavedItem): string {
  const body = markdownText(item.text);
  return item.kind === "reflection" && item.question ? `## ${markdownText(item.question)}\n\n${body}` : body;
}

export function formatSavedDate(value: string): string {
  return new Date(value).toLocaleDateString("en-US", { dateStyle: "medium" });
}

function failure(title: string, error: unknown) {
  return showToast({
    style: Toast.Style.Failure,
    title,
    message: error instanceof Error ? error.message : String(error),
  });
}

/** The Saved list, shared by every view that can save or show something. */
export function useSaved() {
  const saved = useStored<SavedItem[]>(KEYS.saved, [], savedList);

  function isSaved(item: NewSaved): boolean {
    return saved.value.some((s) => sameSaved(s, item));
  }

  /** Adds the item unless it's already there. Resolves to false when the write failed. */
  async function save(item: NewSaved): Promise<boolean> {
    let already = false;
    try {
      await saved.update((list) => {
        already = list.some((s) => sameSaved(s, item));
        return addSaved(list, item);
      });
      await showToast({ style: Toast.Style.Success, title: already ? "Already saved" : "Saved" });
      return true;
    } catch (error) {
      await failure("Couldn't save", error);
      return false;
    }
  }

  async function removeWhere(match: (s: SavedItem) => boolean) {
    let removed: SavedItem[] = [];
    try {
      await saved.update((list) => {
        removed = list.filter(match);
        return list.filter((s) => !match(s));
      });
      // A second quick press finds nothing left. Leave the first toast up, because its Undo still has the item.
      if (removed.length === 0) return;
      await showToast({
        style: Toast.Style.Success,
        title: "Removed from Saved",
        primaryAction: {
          title: "Undo",
          onAction: () =>
            saved.update((list) => putBack(list, removed)).catch((error) => failure("Couldn't put it back", error)),
        },
      });
    } catch (error) {
      await failure("Couldn't remove it", error);
    }
  }

  /**
   * Save or remove, decided by what the action showed when it was pressed. Two quick presses of Save
   * then both save, instead of the second one quietly removing what the first added.
   */
  function toggle(item: NewSaved) {
    return isSaved(item) ? removeWhere((s) => sameSaved(s, item)) : save(item);
  }

  function remove(item: SavedItem) {
    return removeWhere((s) => s.id === item.id);
  }

  return { items: saved.value, isLoading: saved.isLoading, isSaved, save, toggle, remove, update: saved.update };
}

export type SavedState = ReturnType<typeof useSaved>;

/** Shortcut for every Save action, so it's the same key everywhere. */
export const SAVE_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "s" },
  Windows: { modifiers: ["ctrl"], key: "s" },
};
