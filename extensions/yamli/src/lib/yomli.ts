/* The engine, set up with the preferences and the picks saved by earlier commands. */
import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { createEngine, type Engine } from "../engine/index.ts";
import { lexiconData } from "../engine/data/lexicon.generated.ts";

export const PICKS_KEY = "yomli.picks";

export interface Yomli {
  engine: Engine;
  /** What is stored, if it cannot be read. It stays as it is, and nothing is saved, until `clear`. */
  unreadable(): string | undefined;
  /** Resolves when all picks so far are stored; rejects once if storing failed. */
  saved(): Promise<void>;
  /**
   * Runs `edit` once earlier changes are done, and stores it. When it cannot be stored, this rejects
   * and the engine goes back to what is stored, so a later save cannot write the change after all.
   */
  change(edit: (engine: Engine) => void): Promise<void>;
}

export async function loadYomli(): Promise<Yomli> {
  // A failed read throws here, so the next pick cannot overwrite what is stored.
  let stored = await LocalStorage.getItem<string>(PICKS_KEY);
  const { dialect } = getPreferenceValues<Preferences>();
  let queue = Promise.resolve();
  let failure: { error: unknown } | undefined;
  /** The newest picks that no write has taken yet. */
  let pending: string | undefined;

  // Each save holds all picks, so only the newest needs writing.
  async function write(): Promise<void> {
    if (pending === undefined) return;
    const picks = pending;
    pending = undefined;
    try {
      await LocalStorage.setItem(PICKS_KEY, picks);
      stored = picks;
      // This write makes up for any that failed.
      failure = undefined;
    } catch (error) {
      failure = { error };
    }
  }

  const engine = createEngine({
    lexicon: lexiconData,
    dialect,
    store: {
      load: () => stored ?? null,
      save(picks) {
        // Saves made in one go, as when an entry is replaced, become one write.
        pending = picks;
        queue = queue.then(write);
      },
    },
  });

  async function saved(): Promise<void> {
    await queue;
    if (!failure) return;
    const { error } = failure;
    failure = undefined;
    throw error;
  }

  let changes = Promise.resolve();
  function change(edit: (engine: Engine) => void): Promise<void> {
    const changed = changes.then(async () => {
      try {
        edit(engine);
        await saved();
      } catch (error) {
        engine.user.reload();
        throw error;
      }
    });
    changes = changed.catch(() => {});
    return changed;
  }

  const unreadable = (): string | undefined => (engine.user.unreadable ? stored : undefined);

  return { engine, unreadable, saved, change };
}
