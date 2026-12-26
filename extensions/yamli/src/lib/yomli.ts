/* The engine, set up with the preferences and the picks saved by earlier commands. */
import { getPreferenceValues, LocalStorage } from '@raycast/api';
import { createEngine, type Engine } from '../engine/index.ts';
import { lexiconData } from '../engine/data/lexicon.generated.ts';

export const PICKS_KEY = 'yomli.picks';

export interface Yomli {
  engine: Engine;
  /** Resolves when all picks so far are stored; rejects once if storing failed. */
  saved(): Promise<void>;
}

export async function loadYomli(): Promise<Yomli> {
  // A failed read throws here, so the next pick cannot overwrite what is stored.
  const data = await LocalStorage.getItem<string>(PICKS_KEY);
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
      load: () => data ?? null,
      save(picks) {
        // Saves made in one go, as when an entry is replaced, become one write.
        pending = picks;
        queue = queue.then(write);
      },
    },
  });

  return {
    engine,
    async saved() {
      await queue;
      if (!failure) return;
      const { error } = failure;
      failure = undefined;
      throw error;
    },
  };
}
