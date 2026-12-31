export type Generation = { current: number };

export type PageResult<T> = { readonly stale: true } | { readonly stale: false; readonly value: T };

export async function loadPage<T>(generation: Generation, load: () => Promise<T>): Promise<PageResult<T>> {
  const started = generation.current;
  try {
    const value = await load();
    return generation.current === started ? { stale: false, value } : { stale: true };
  } catch (error) {
    if (generation.current !== started) return { stale: true };
    throw error;
  }
}

export const AUTO_PAGE_LIMIT = 3;

export function nextPageAction(state: {
  readonly rows: number;
  readonly pageSize: number;
  readonly hasMore: boolean;
  readonly automaticPages: number;
  readonly failed: boolean;
}): "load" | "offer" | "none" {
  if (!state.hasMore) return "none";
  if (state.failed) return "offer";
  if (state.rows >= state.pageSize) return "none";
  return state.automaticPages < AUTO_PAGE_LIMIT ? "load" : "offer";
}
