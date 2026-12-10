import { useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import type Stripe from "stripe";
import { createStripeClient } from "@src/lib/stripe-client";
import { ScopeChangedError } from "@src/lib/scope-guard";
import { describeErrorForLog } from "@src/lib/widgets/errors";
import type { WidgetTarget } from "@src/lib/widgets/target";

const logError = (error: unknown) => console.error(describeErrorForLog(error));

type Scoped<T> = { scope: string; updatedAt: number; value: T };

/**
 * Loads data cached per `scope` (undefined: not yet known, nothing runs). The scope is the hook's argument, so
 * Raycast's cache of one scope is never shown for another, and anything cached under another scope is dropped.
 * `load` must return only what the card shows (it is cached); it may read `previous`, the last value for this scope.
 */
export const useScopedData = <T>(scope: string | undefined, load: (previous: T | undefined) => Promise<T>) => {
  const loadRef = useRef(load);
  loadRef.current = load;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const previousRef = useRef<Scoped<T> | undefined>(undefined);

  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (requested: string): Promise<Scoped<T>> => {
      if (scopeRef.current !== requested) throw new ScopeChangedError();
      const previous = previousRef.current?.scope === requested ? previousRef.current.value : undefined;
      const value = await loadRef.current(previous);
      // A response for a scope the card no longer shows is dropped.
      if (scopeRef.current !== requested) throw new ScopeChangedError();
      return { scope: requested, updatedAt: Date.now(), value };
    },
    [scope ?? ""],
    { execute: scope !== undefined, onError: logError },
  );

  const scoped = scope !== undefined && data?.scope === scope ? data : undefined;
  previousRef.current = scoped;
  return {
    data: scoped?.value,
    updatedAt: scoped?.updatedAt,
    error: scope !== undefined ? error : undefined,
    isLoading,
    revalidate,
  };
};

/**
 * Loads a single-account widget's data for `target` with a client for its key, cached per target scope (profile,
 * environment and key fingerprint). Read-only: `load` gets a client, but widgets never call a Stripe write.
 */
export const useWidgetData = <T>(
  target: WidgetTarget | undefined,
  load: (client: Stripe, target: WidgetTarget) => Promise<T>,
) => {
  const targetRef = useRef(target);
  targetRef.current = target;
  return useScopedData<T>(target?.scope, () => {
    const current = targetRef.current;
    if (!current) throw new ScopeChangedError();
    return load(createStripeClient(current.apiKey), current);
  });
};
