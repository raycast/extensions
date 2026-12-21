import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { useMemo } from "react";
import { compliments } from "../data/compliments.schema";
import type { ComplimentItem } from "./compliments";
import { putBack, useSaved, type NewSaved } from "./saved";
import { customList, KEYS, newId, stringList, useStored, type CustomCompliment, type SavedItem } from "./storage";

const library: ComplimentItem[] = compliments.map((c) => ({ ...c, custom: false }));

/** Edits and deletes touch two stored lists, so each one finishes, or is undone, before the next starts. */
let lastChange: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(change: () => Promise<T>): Promise<T> {
  const run = lastChange.then(change);
  lastChange = run.catch(() => undefined);
  return run;
}

/** Undoes the first of two writes after the second failed. When that fails too, the error says what's left. */
async function undoAfter(error: unknown, undo: () => Promise<unknown>, leftover: string): Promise<never> {
  const undone = await undo().then(
    () => true,
    () => false,
  );
  throw undone ? error : new Error(leftover);
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [id, ...list];
}

export function savedCompliment(item: ComplimentItem): NewSaved {
  return { kind: "compliment", text: item.text, sourceId: item.id };
}

/** Library + user-written compliments, with saved and hidden state, shared by every compliment view. */
export function useCompliments() {
  const saved = useSaved();
  const hidden = useStored<string[]>(KEYS.hidden, [], stringList);
  const custom = useStored<CustomCompliment[]>(KEYS.custom, [], customList);

  const all = useMemo<ComplimentItem[]>(
    () => [...custom.value.map((c) => ({ ...c, custom: true })), ...library],
    [custom.value],
  );

  return {
    all,
    hidden: hidden.value,
    isLoading: saved.isLoading || hidden.isLoading || custom.isLoading,
    isSaved: (item: ComplimentItem) => saved.isSaved(savedCompliment(item)),
    toggleSaved: (item: ComplimentItem) => saved.toggle(savedCompliment(item)),
    toggleHidden: (id: string) => hidden.update((list) => toggle(list, id)),
    saveCustom: (entry: Omit<CustomCompliment, "id" | "createdAt"> & { id?: string }) =>
      oneAtATime(async () => {
        const before: { edit?: CustomCompliment } = {};
        const next = await custom.update((list) => {
          before.edit = list.find((c) => c.id === entry.id);
          if (before.edit) {
            return list.map((c) => (c.id === entry.id ? { ...c, ...entry, id: c.id } : c));
          }
          return [{ ...entry, id: newId("custom"), createdAt: new Date().toISOString() }, ...list];
        });
        // A saved copy of an edited compliment should read the same as the compliment.
        const original = before.edit;
        if (original) {
          try {
            await saved.update((list) =>
              list.map((s) => (s.kind === "compliment" && s.sourceId === original.id ? { ...s, text: entry.text } : s)),
            );
          } catch (error) {
            await undoAfter(
              error,
              () => custom.update((list) => list.map((c) => (c.id === original.id ? original : c))),
              "The compliment changed, but its copy in Saved didn't. Try again.",
            );
          }
        }
        return next;
      }),
    deleteCustom: async (item: ComplimentItem) => {
      const confirmed = await confirmAlert({
        title: "Delete this compliment?",
        message: saved.isSaved(savedCompliment(item)) ? "It will also be removed from Saved." : undefined,
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
      try {
        await oneAtATime(async () => {
          const isCopy = (s: SavedItem) => s.kind === "compliment" && s.sourceId === item.id;
          let copies: SavedItem[] = [];
          await saved.update((list) => {
            copies = list.filter(isCopy);
            return list.filter((s) => !isCopy(s));
          });
          try {
            await custom.update((list) => list.filter((c) => c.id !== item.id));
          } catch (error) {
            await undoAfter(
              error,
              () => saved.update((list) => putBack(list, copies)),
              "It's gone from Saved, but still in your compliments. Try again.",
            );
          }
        });
        await showToast({ style: Toast.Style.Success, title: "Compliment deleted" });
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn't delete it",
          message: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}

export type ComplimentsState = ReturnType<typeof useCompliments>;
