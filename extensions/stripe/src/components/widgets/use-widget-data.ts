import { useMemo, useRef } from "react";
import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type Stripe from "stripe";
import { createWidgetStripeClient } from "@src/lib/stripe-client";
import { ScopeChangedError } from "@src/lib/scope-guard";
import { widgetLoadDeadline, type WidgetName } from "@src/lib/widgets/constants";
import { describeErrorForLog } from "@src/lib/widgets/errors";
import { ErrorScopes, WIDGET_CACHE_VERSION, readEnvelope, type ScopedEnvelope } from "@src/lib/widgets/scoped-cache";
import type { WidgetTarget } from "@src/lib/widgets/target";

const logError = (error: unknown) => console.error(describeErrorForLog(error));

/**
 * One Raycast `Cache` per widget, in its own namespace. Widgets run as separate processes at the same time; sharing one
 * cache directory (what `useCachedPromise` does when callers pass the same function) lets one process clear the
 * directory while another reads its journal, which crashed the card. Any cache failure means "no cached data", never
 * a broken widget.
 */
const caches = new Map<WidgetName, Cache | null>();

const openCache = (widget: WidgetName): Cache | undefined => {
  if (!caches.has(widget)) {
    try {
      caches.set(widget, new Cache({ namespace: `stripe-widget-${widget}` }));
    } catch (error) {
      logError(error);
      caches.set(widget, null);
    }
  }
  return caches.get(widget) ?? undefined;
};

const readCached = (widget: WidgetName, scope: string): unknown => {
  try {
    const raw = openCache(widget)?.get(scope);
    return raw === undefined ? undefined : JSON.parse(raw);
  } catch (error) {
    logError(error);
    return undefined;
  }
};

const writeCached = (widget: WidgetName, scope: string, envelope: unknown) => {
  try {
    openCache(widget)?.set(scope, JSON.stringify(envelope));
  } catch (error) {
    logError(error);
  }
};

/** What a load gets besides the previous value: `deadline` (unix ms) after which it requests no further list page. */
export type WidgetLoadContext = { deadline: number };

/**
 * Loads data cached per widget and `scope` (undefined: not yet known, nothing runs). Widget name and scope are the
 * hook's arguments, the widget picks its own cache namespace and the envelope stores both, so one widget's data never
 * shows in another, or one account's under another. Anything
 * cached for another widget, scope or build, or whose value fails `isValid`, is dropped; so is an error from a load
 * for another scope. `load` must return only what the card shows (it is cached); it may read `previous`, the last
 * value for this scope, and must stop reading lists at `context.deadline` (see `listCapped`), returning what it read
 * marked as truncated: that result is shown and cached like any capped one.
 */
export const useScopedData = <T>(
  widget: WidgetName,
  scope: string | undefined,
  load: (previous: T | undefined, context: WidgetLoadContext) => Promise<T>,
  isValid: (value: unknown) => value is T,
) => {
  const loadRef = useRef(load);
  loadRef.current = load;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const previousRef = useRef<ScopedEnvelope<T> | undefined>(undefined);
  const errorScopes = useRef(new ErrorScopes()).current;

  const cached = useMemo(
    () => (scope === undefined ? undefined : readEnvelope(readCached(widget, scope), { widget, scope }, isValid)),
    // `isValid` is a stable module-level guard per widget, so it is not a dependency.
    [widget, scope],
  );

  const { data, error, isLoading, revalidate } = usePromise(
    async (name: WidgetName, requested: string): Promise<ScopedEnvelope<T>> => {
      try {
        const context: WidgetLoadContext = { deadline: widgetLoadDeadline() };
        if (scopeRef.current !== requested) throw new ScopeChangedError();
        const previous = previousRef.current?.scope === requested ? previousRef.current.value : undefined;
        const value = await loadRef.current(previous, context);
        // A response for a scope the card no longer shows is dropped.
        if (scopeRef.current !== requested) throw new ScopeChangedError();
        const envelope: ScopedEnvelope<T> = {
          widget: name,
          version: WIDGET_CACHE_VERSION,
          scope: requested,
          updatedAt: Date.now(),
          value,
        };
        writeCached(name, requested, envelope);
        return envelope;
      } catch (caught) {
        throw errorScopes.record(caught, requested);
      }
    },
    [widget, scope ?? ""],
    { execute: scope !== undefined, onError: logError },
  );

  const loaded = readEnvelope(data, { widget, scope }, isValid);
  // This process's own load is the newest data for the scope: comparing timestamps with the cache could prefer an
  // older value written under a skewed clock.
  const scoped = loaded ?? cached;
  previousRef.current = scoped;
  return {
    data: scoped?.value,
    updatedAt: scoped?.updatedAt,
    error: errorScopes.pick(error, scope),
    isLoading,
    revalidate,
  };
};

/**
 * Loads a single-account widget's data for `target` with a client for its key, cached per widget and target scope
 * (profile, environment and key fingerprint). The client uses the widget request settings (a short timeout, one
 * retry), so a slow request can't outlast the refresh. Read-only: `load` gets a client, but widgets never call a Stripe write.
 */
export const useWidgetData = <T>(
  widget: WidgetName,
  target: WidgetTarget | undefined,
  load: (client: Stripe, target: WidgetTarget, context: WidgetLoadContext) => Promise<T>,
  isValid: (value: unknown) => value is T,
) => {
  const targetRef = useRef(target);
  targetRef.current = target;
  return useScopedData<T>(
    widget,
    target?.scope,
    (_previous, context) => {
      const current = targetRef.current;
      if (!current) throw new ScopeChangedError();
      return load(createWidgetStripeClient(current.apiKey), current, context);
    },
    isValid,
  );
};
