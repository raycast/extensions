import { useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import type Stripe from "stripe";
import { createStripeClient } from "@src/lib/stripe-client";
import { ScopeChangedError } from "@src/lib/scope-guard";
import type { WidgetName } from "@src/lib/widgets/constants";
import { describeErrorForLog } from "@src/lib/widgets/errors";
import { ErrorScopes, WIDGET_CACHE_VERSION, readEnvelope, type ScopedEnvelope } from "@src/lib/widgets/scoped-cache";
import type { WidgetTarget } from "@src/lib/widgets/target";

const logError = (error: unknown) => console.error(describeErrorForLog(error));

/**
 * Loads data cached per widget and `scope` (undefined: not yet known, nothing runs). Widget name and scope are the
 * hook's arguments and are stored in the cached envelope, so Raycast's cache (shared by every entry point, keyed by
 * function text and arguments) never shows one widget's data in another, or one account's under another. Anything
 * cached for another widget, scope or build, or whose value fails `isValid`, is dropped; so is an error from a load
 * for another scope. `load` must return only what the card shows (it is cached); it may read `previous`, the last
 * value for this scope.
 */
export const useScopedData = <T>(
  widget: WidgetName,
  scope: string | undefined,
  load: (previous: T | undefined) => Promise<T>,
  isValid: (value: unknown) => value is T,
) => {
  const loadRef = useRef(load);
  loadRef.current = load;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const previousRef = useRef<ScopedEnvelope<T> | undefined>(undefined);
  const errorScopes = useRef(new ErrorScopes()).current;

  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (name: WidgetName, requested: string): Promise<ScopedEnvelope<T>> => {
      try {
        if (scopeRef.current !== requested) throw new ScopeChangedError();
        const previous = previousRef.current?.scope === requested ? previousRef.current.value : undefined;
        const value = await loadRef.current(previous);
        // A response for a scope the card no longer shows is dropped.
        if (scopeRef.current !== requested) throw new ScopeChangedError();
        return { widget: name, version: WIDGET_CACHE_VERSION, scope: requested, updatedAt: Date.now(), value };
      } catch (caught) {
        throw errorScopes.record(caught, requested);
      }
    },
    [widget, scope ?? ""],
    { execute: scope !== undefined, onError: logError },
  );

  const scoped = readEnvelope(data, { widget, scope }, isValid);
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
 * (profile, environment and key fingerprint). Read-only: `load` gets a client, but widgets never call a Stripe write.
 */
export const useWidgetData = <T>(
  widget: WidgetName,
  target: WidgetTarget | undefined,
  load: (client: Stripe, target: WidgetTarget) => Promise<T>,
  isValid: (value: unknown) => value is T,
) => {
  const targetRef = useRef(target);
  targetRef.current = target;
  return useScopedData<T>(
    widget,
    target?.scope,
    () => {
      const current = targetRef.current;
      if (!current) throw new ScopeChangedError();
      return load(createStripeClient(current.apiKey), current);
    },
    isValid,
  );
};
