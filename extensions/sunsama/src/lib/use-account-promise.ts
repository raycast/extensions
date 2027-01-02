import { useCachedPromise } from "@raycast/utils";
import { shownSession } from "./mcp";

/**
 * `useCachedPromise` for account data, with a cache per sign-in. A list left
 * open, or a change rolled back after someone else signed in, then writes to
 * the old sign-in's cache, which is never read again. The sign-in goes in as an
 * extra last argument, so pass every argument the loader takes.
 */
export const useAccountPromise: typeof useCachedPromise = (
  load: (...args: unknown[]) => Promise<unknown>,
  args?: unknown[],
  options?: object,
) => useCachedPromise(load, [...(args ?? []), shownSession() ?? ""], options);
