import { Cache } from '@raycast/api';

import { DocPage } from './docs';
import { BodyCorpus, crawlCorpus } from './docs-search';

// Its own namespace, so cached previews and lists can't evict the index (each holds 10 MB).
const cache = new Cache({ namespace: 'docs-body' });
const KEY = 'corpus.v1';
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

export function readCorpus(): BodyCorpus | undefined {
  const json = cache.get(KEY);
  if (!json) return undefined;
  try {
    return JSON.parse(json) as BodyCorpus;
  } catch {
    return undefined;
  }
}

export const isStale = (corpus: BodyCorpus) =>
  Date.now() - corpus.refreshedAt > REFRESH_AFTER_MS;

const save = (corpus: BodyCorpus) => cache.set(KEY, JSON.stringify(corpus));

/** Brings the cached corpus up to date with `pages` and saves it, also while it runs. */
export async function refreshCorpus(
  pages: DocPage[],
  previous: BodyCorpus | undefined,
  onProgress?: (done: number, total: number) => void,
) {
  const result = await crawlCorpus(pages, previous, {
    onProgress,
    checkpoint: save,
  });
  save(result.corpus);
  return result;
}
