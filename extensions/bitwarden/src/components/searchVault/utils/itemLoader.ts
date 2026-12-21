import type { Bitwarden } from "~/api/bitwarden";
import type { Item } from "~/types/vault";
import { FailedToLoadVaultItemsError } from "~/utils/errors";

// Scoped to one unlocked VaultProvider. Pushed screens keep a snapshot of the
// context, so they need access to the same request even after it has settled.
export function createItemLoader(cli: Pick<Bitwarden, "listItems" | "getItem">, initialItems: Item[]) {
  const cached = new WeakSet(initialItems);
  let batch: Promise<Item[]> | undefined;
  const pending = new Map<string, Promise<Item>>();

  async function loadAll() {
    const request = cli.listItems().then(({ error, result }) => {
      if (error) throw error;
      return result;
    });
    batch = request;
    try {
      return await request;
    } catch (error) {
      if (batch === request) batch = undefined;
      throw error;
    }
  }

  async function resolve(item: Item): Promise<Item> {
    if (!cached.has(item)) return item;
    let live: Item | undefined;
    if (batch) {
      live = (await batch).find((candidate) => candidate.id === item.id);
    } else {
      // Only needed during a sync before listing has begun, or on retry.
      let request = pending.get(item.id);
      if (!request) {
        request = cli
          .getItem(item.id)
          .then(({ error, result }) => {
            if (error) throw error;
            return result;
          })
          .finally(() => pending.delete(item.id));
        pending.set(item.id, request);
      }
      live = await request;
    }
    if (!live || live.id !== item.id || live.deletedDate) {
      throw new FailedToLoadVaultItemsError("Item unavailable. Return to the vault and sync.");
    }
    if (live.reprompt && !item.reprompt) {
      throw new FailedToLoadVaultItemsError("Protection changed. Reopen this item to confirm your master password.");
    }
    return live;
  }

  return { loadAll, resolve, isCached: (item: Item) => cached.has(item) };
}
