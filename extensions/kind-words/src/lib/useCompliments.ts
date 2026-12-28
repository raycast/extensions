import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo } from "react";
import { libraryWith, type ComplimentItem } from "./compliments";
import { oneAtATime, putBack, useSaved, type NewSaved } from "./saved";
import { customList, KEYS, newId, stringList, useStored, type CustomCompliment, type SavedItem } from "./storage";

/** Undoes the first of two writes after the second failed. When that fails too, the error says what's left. */
async function undoAfter(error: unknown, undo: () => Promise<unknown>, leftover: string): Promise<never> {
  const undone = await undo().then(
    () => true,
    () => false,
  );
  throw undone ? error : new Error(leftover);
}

export function savedCompliment(item: ComplimentItem): NewSaved {
  return { kind: "compliment", text: item.text, sourceId: item.id };
}

/** Library + user-written compliments, with saved and hidden state, shared by every compliment view. */
export function useCompliments() {
  const saved = useSaved();
  const hidden = useStored<string[]>(KEYS.hidden, [], stringList);
  const custom = useStored<CustomCompliment[]>(KEYS.custom, [], customList);

  const all = useMemo(() => libraryWith(custom.value), [custom.value]);
  const savedIds = useMemo(
    () => new Set(saved.items.filter((s) => s.kind === "compliment").map((s) => s.sourceId)),
    [saved.items],
  );
  /** Saved lines that an update took out of the library. */
  const retired = useMemo(() => {
    const ids = new Set(all.map((c) => c.id));
    return saved.items.filter((s) => s.kind === "compliment" && !ids.has(s.sourceId ?? ""));
  }, [all, saved.items]);

  async function setHidden(id: string, hide: boolean) {
    let changed = false;
    try {
      await hidden.update((list) => {
        if (list.includes(id) === hide) return list;
        changed = true;
        return hide ? [id, ...list] : list.filter((x) => x !== id);
      });
    } catch (error) {
      await showFailureToast(error, {
        title: hide ? "Couldn't hide the compliment" : "Couldn't unhide the compliment",
      });
      return;
    }
    if (!hide || !changed) return;
    await showToast({
      style: Toast.Style.Success,
      title: "Hidden",
      message: "It won't come up again.",
      primaryAction: {
        title: "Undo",
        onAction: async (toast) => {
          await toast.hide().catch(() => undefined);
          await setHidden(id, false);
        },
      },
    }).catch(() => undefined);
  }

  return {
    all,
    hidden: hidden.value,
    isLoading: saved.isLoading || hidden.isLoading || custom.isLoading,
    error: hidden.error ?? custom.error ?? saved.error,
    reload: () => {
      hidden.reload();
      custom.reload();
      saved.reload();
    },
    savedIds,
    isSaved: (item: ComplimentItem) => savedIds.has(item.id),
    toggleSaved: (item: ComplimentItem) => saved.toggle(savedCompliment(item)),
    retired,
    removeSaved: saved.remove,
    setHidden,
    saveCustom: (entry: Omit<CustomCompliment, "id"> & { id?: string }) =>
      oneAtATime(async () => {
        const before: { edit?: CustomCompliment } = {};
        const next = await custom.update((list) => {
          before.edit = list.find((c) => c.id === entry.id);
          if (before.edit) {
            return list.map((c) => (c.id === entry.id ? { ...c, ...entry, id: c.id } : c));
          }
          if (entry.id) throw new Error("This compliment is no longer available.");
          return [{ ...entry, id: newId("custom") }, ...list];
        });
        // A saved copy of an edited compliment should read the same as the compliment.
        const original = before.edit;
        if (original) {
          try {
            await saved.update((list) =>
              list.map((s) =>
                s.kind === "compliment" && s.sourceId === original.id && s.text !== entry.text
                  ? { ...s, text: entry.text }
                  : s,
              ),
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
        message: "If you saved it, it will also be removed from Saved.",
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
        await showToast({ style: Toast.Style.Success, title: "Compliment deleted" }).catch(() => undefined);
      } catch (error) {
        await showFailureToast(error, { title: "Couldn't delete it" });
      }
    },
  };
}

export type ComplimentsState = ReturnType<typeof useCompliments>;
