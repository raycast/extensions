import { LocalStorage } from "@raycast/api";

const DISMISSED_IDS_KEY = "dismissedSentLinkIds";

// Derived from the manifest-generated type so renaming a preference in package.json is a compile error here.
export type DismissalPreferences = Pick<
  Preferences.LinksFromIphone,
  "dismissSentLinksOnOpen" | "dismissSentLinksAfterSendBack"
>;

function parseDismissedIds(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

async function readDismissedIds(): Promise<string[]> {
  return parseDismissedIds(await LocalStorage.getItem<string>(DISMISSED_IDS_KEY));
}

let storageQueue: Promise<void> = Promise.resolve();

function queueStorageOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = storageQueue.then(operation);
  storageQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

// Custom queue instead of useLocalStorage: every operation re-reads storage inside a serialized
// read-modify-write queue, so dismiss/undo/restore racing each other can't resurrect stale ids.
export class DismissedLinks {
  private ids: string[] = [];

  load(): Promise<string[]> {
    return queueStorageOperation(async () => {
      this.ids = await readDismissedIds();
      return this.ids;
    });
  }

  dismiss(id: string): Promise<string[]> {
    return queueStorageOperation(async () => {
      const ids = await readDismissedIds();
      if (ids.includes(id)) {
        this.ids = ids;
        return ids;
      }
      const next = [...ids, id];
      await LocalStorage.setItem(DISMISSED_IDS_KEY, JSON.stringify(next));
      this.ids = next;
      return next;
    });
  }

  undo(id: string): Promise<string[]> {
    return queueStorageOperation(async () => {
      const ids = await readDismissedIds();
      const next = ids.filter((dismissedId) => dismissedId !== id);
      this.ids = next;
      if (next.length !== ids.length) {
        await LocalStorage.setItem(DISMISSED_IDS_KEY, JSON.stringify(next));
      }
      return next;
    });
  }

  restore(): Promise<string[]> {
    return queueStorageOperation(async () => {
      const ids = await readDismissedIds();
      this.ids = [];
      if (ids.length > 0) {
        await LocalStorage.setItem(DISMISSED_IDS_KEY, JSON.stringify([]));
      }
      return [];
    });
  }
}

export function resolveDismissalPreferences(preferences: DismissalPreferences): {
  dismissOnOpen: boolean;
  dismissAfterSendBack: boolean;
} {
  return {
    dismissOnOpen: preferences.dismissSentLinksOnOpen ?? true,
    dismissAfterSendBack: preferences.dismissSentLinksAfterSendBack ?? false,
  };
}

export function resolveSendBackAction(
  dismissAfterSendBack: boolean,
  id: string,
  dismissLink: (id: string, toastTitle?: string) => Promise<void>,
): { showHud: boolean; onSent?: () => Promise<void> } {
  return dismissAfterSendBack
    ? { showHud: false, onSent: () => dismissLink(id, "Sent back and dismissed") }
    : { showHud: true };
}

export function splitSentLinks<T extends { id: string }>(
  sent: readonly T[],
  dismissedIds: readonly string[],
): { visible: T[]; hiddenCount: number } {
  const dismissed = new Set(dismissedIds);
  const visible = sent.filter((item) => !dismissed.has(item.id));
  return { visible, hiddenCount: sent.length - visible.length };
}
