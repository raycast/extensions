import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { createHash } from "node:crypto";
import { customList, KEYS, readJSON, useSavedItems, type SavedItem, type SavedKind } from "./storage";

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
  // Independent commands saving the same thing must address the same record.
  const identity =
    item.sourceId && (item.kind === "compliment" || item.kind === "question")
      ? [item.kind, item.sourceId]
      : [item.kind, item.text, item.to ?? "", item.question ?? ""];
  const id = createHash("sha256").update(JSON.stringify(identity)).digest("hex");
  return [{ ...item, id, savedAt: now.toISOString() }, ...list];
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
    .replace(/^[ \t]+/gm, (indent) => "\u00a0".repeat(indent.replace(/\t/g, "    ").length))
    .replace(/[\\`*_{}[\]()#+\-.!|<>~&=$]/g, "\\$&")
    .replace(/\r?\n/g, "  \n");
}

export function savedMarkdown(item: SavedItem): string {
  const body = markdownText(item.text);
  return item.kind === "reflection" && item.question ? `## ${markdownText(item.question)}\n\n${body}` : body;
}

export function formatSavedDate(value: string): string {
  return new Date(value).toLocaleDateString("en-US", { dateStyle: "medium" });
}

// An edit or deletion touches both Custom and Saved. Queue saves and Undo behind the whole change.
let lastChange: Promise<unknown> = Promise.resolve();
export function oneAtATime<T>(change: () => Promise<T>): Promise<T> {
  const run = lastChange.then(change);
  lastChange = run.catch(() => undefined);
  return run;
}

async function currentSource<T extends NewSaved>(item: T): Promise<T> {
  if (item.kind !== "compliment" || !item.sourceId?.startsWith("custom-")) return item;
  const source = (await readJSON(KEYS.custom, [], customList)).find((c) => c.id === item.sourceId);
  if (!source) throw new Error("This compliment is no longer available.");
  return { ...item, text: source.text };
}

/** The Saved list, shared by every view that can save or show something. */
export function useSaved() {
  const saved = useSavedItems();

  function isSaved(item: NewSaved): boolean {
    return saved.value.some((s) => sameSaved(s, item));
  }

  /** Adds the item unless it's already there. Resolves to false when the write failed. */
  async function save(item: NewSaved): Promise<boolean> {
    let already = false;
    try {
      await oneAtATime(async () => {
        const current = await currentSource(item);
        await saved.update((list) => {
          const next = addSaved(list, current);
          already = next.length === list.length;
          return next;
        });
      });
      await showToast({ style: Toast.Style.Success, title: already ? "Already saved" : "Saved" }).catch(
        () => undefined,
      );
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't save" });
      return false;
    }
  }

  async function removeWhere(match: (s: SavedItem) => boolean) {
    let removed: SavedItem[] = [];
    try {
      await oneAtATime(() =>
        saved.update((list) => {
          removed = list.filter(match);
          return removed.length ? list.filter((s) => !match(s)) : list;
        }),
      );
      // A second quick press finds nothing left. Leave the first toast up, because its Undo still has the item.
      if (removed.length === 0) return;
      await showToast({
        style: Toast.Style.Success,
        title: "Removed from Saved",
        primaryAction: {
          title: "Undo",
          onAction: async (toast) => {
            await toast.hide().catch(() => undefined);
            await oneAtATime(async () => {
              const current = await Promise.all(removed.map(currentSource));
              await saved.update((list) => putBack(list, current));
            }).catch((error) => showFailureToast(error, { title: "Couldn't put it back" }));
          },
        },
      }).catch(() => undefined);
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't remove it" });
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

  return {
    items: saved.value,
    isLoading: saved.isLoading,
    error: saved.error,
    reload: saved.reload,
    isSaved,
    save,
    toggle,
    remove,
    update: saved.update,
  };
}

export type SavedState = ReturnType<typeof useSaved>;
