/**
 * Guards async Stripe reads against a profile, environment or key switch while the request is in flight.
 * No Raycast imports here, so this module is unit tested.
 *
 * `@raycast/utils` updates its callbacks during render but aborts the running request only in a later effect,
 * so a response can resolve after the scope changed and be written to the new scope's cache. Throwing an error
 * named "AbortError" makes `usePromise` drop the response silently (no onData, no onError, no toast).
 */

/** Thrown when the scope changed while a request was running. `usePromise` ignores errors with this name. */
export class ScopeChangedError extends Error {
  constructor() {
    super("The Stripe profile, environment or API key changed while loading");
    this.name = "AbortError";
  }
}

/**
 * Throws a `ScopeChangedError` when `current` is no longer the scope a request `started` in.
 *
 * @example
 * const started = scopeRef.current;
 * const result = await fetch();
 * assertScopeUnchanged(started, scopeRef.current, isSameScope);
 */
export const assertScopeUnchanged = <S>(started: S, current: S, isSame: (a: S, b: S) => boolean): void => {
  if (!isSame(started, current)) throw new ScopeChangedError();
};
