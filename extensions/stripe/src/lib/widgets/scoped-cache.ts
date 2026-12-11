import type { WidgetName } from "@src/lib/widgets/constants";

/**
 * The envelope widgets cache their data in, and the checks that decide whether a cached envelope or an error belongs to
 * the card asking for it. No Raycast imports here.
 *
 * Raycast's cache is shared by every entry point of the extension, and `useCachedPromise` keys it by the hash of the
 * function's source text plus its arguments. Widgets share one data hook (the same function text), so the widget name
 * is part of the arguments and of the envelope: one widget never reads another's data, even where keys coincide.
 */

/** Bump when the shape of any widget's cached value changes, so data cached by an older build is dropped. */
export const WIDGET_CACHE_VERSION = 9;

export type ScopedEnvelope<T> = {
  widget: WidgetName;
  version: number;
  scope: string;
  /** Unix ms of the load the value came from. */
  updatedAt: number;
  value: T;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/**
 * The cached envelope if it was written by `widget` for `scope` by this build and its value passes `isValid`, else
 * undefined (the card then loads afresh, as on a first launch).
 */
export const readEnvelope = <T>(
  cached: unknown,
  expected: { widget: WidgetName; scope: string | undefined },
  isValid: (value: unknown) => value is T,
): ScopedEnvelope<T> | undefined => {
  if (expected.scope === undefined || !isRecord(cached)) return undefined;
  if (cached.widget !== expected.widget || cached.scope !== expected.scope) return undefined;
  if (cached.version !== WIDGET_CACHE_VERSION || typeof cached.updatedAt !== "number") return undefined;
  if (!isValid(cached.value)) return undefined;
  return cached as ScopedEnvelope<T>;
};

const toError = (value: unknown): Error => {
  if (!isRecord(value)) return new Error(String(value));
  const message = typeof value.message === "string" ? value.message : "Widget load failed";
  return Object.assign(new Error(message), value);
};

/**
 * Which scope each load error came from. A failed load for one account must not show under another after a switch:
 * the data hook keeps its last error until the next load settles.
 */
export class ErrorScopes {
  private readonly scopes = new WeakMap<object, string>();

  /**
   * Records that `error` came from a load for `scope`, and returns it as an Error. Anything else is wrapped in one: an
   * object's own fields (Stripe's `type`, `statusCode`, `code`) are copied, so the error is classified the same.
   */
  record(error: unknown, scope: string): Error {
    const wrapped = error instanceof Error ? error : toError(error);
    this.scopes.set(wrapped, scope);
    return wrapped;
  }

  /** `error` if it came from a load for `scope`, else undefined. */
  pick(error: unknown, scope: string | undefined): unknown {
    if (!error || scope === undefined || !isRecord(error)) return undefined;
    return this.scopes.get(error) === scope ? error : undefined;
  }
}

// --------------------------------------------------------------------------------------------- shape checks

export const isArrayOf =
  <T>(isItem: (item: unknown) => boolean) =>
  (value: unknown): value is T[] =>
    Array.isArray(value) && value.every(isItem);

/** `{ currency: string; amount: number }`. */
export const isCurrencyAmount = (value: unknown): boolean =>
  isRecord(value) && typeof value.currency === "string" && typeof value.amount === "number";

/** Every key of `shape` is present on `value` with that `typeof`. */
export const hasFields = (value: unknown, shape: Record<string, "string" | "number" | "boolean" | "object">) =>
  isRecord(value) && Object.entries(shape).every(([key, type]) => typeof value[key] === type && value[key] !== null);
