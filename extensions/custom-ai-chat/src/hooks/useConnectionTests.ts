import { Toast, showToast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { testAllModels, testModelConnection } from "../lib/test-connection";
import { getTestTTL, isStale, loadTestCache, recordTestResults, type TestCache } from "../storage/connection-tests";
import type { ModelRef } from "../types";

export interface ConnectionTests {
  results: Record<string, boolean>;
  retest: () => Promise<void>;
  testOne: (modelKey: string) => Promise<void>;
}

function toResults(models: ModelRef[], data: TestCache): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  const ttl = getTestTTL();
  for (const model of models) {
    const cached = data[model.key];
    // Only expose results still within the validity window; stale entries show
    // no status icon until they are re-tested.
    if (cached && !isStale(cached, ttl)) {
      next[model.key] = cached.ok;
    }
  }
  return next;
}

function sameResults(a: Record<string, boolean>, b: Record<string, boolean>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) {
    return false;
  }
  return keysA.every((key) => b[key] === a[key]);
}

/**
 * Loads cached connection results. On entry, auto-tests only `focusKey` (the
 * last used model) if its cache exceeds the shared TTL. Manual retest still tests all.
 */
export function useConnectionTests(models: ModelRef[], focusKey?: string | null): ConnectionTests {
  const [results, setResults] = useState<Record<string, boolean>>({});
  const autoTestedRef = useRef<string | null>(null);

  useEffect(() => {
    if (models.length === 0) {
      return;
    }
    // Only auto-test once per focus key. Prevent re-runs (e.g. after a chat
    // message updates state) from re-testing and re-setting results in a loop.
    if (autoTestedRef.current === focusKey) {
      return;
    }
    let cancelled = false;

    void (async () => {
      const cache: TestCache = await loadTestCache();
      if (cancelled) {
        return;
      }
      const cachedResults = toResults(models, cache);
      setResults((prev) => (sameResults(prev, cachedResults) ? prev : cachedResults));
      // Mark done only after a successful load. If the effect was torn down
      // (e.g. models ref changed when the async catalog arrives) before this
      // point, the guard stays clear so the re-run can actually load the cache.
      autoTestedRef.current = focusKey ?? "__none__";

      // Auto-test only the focused model (last used), using the shared TTL.
      const stale = focusKey
        ? models.filter((model) => model.key === focusKey && isStale(cache[model.key], getTestTTL()))
        : [];
      if (stale.length === 0) {
        return;
      }

      const fresh = await Promise.all(
        stale.map(async (model) => ({ key: model.key, ok: (await testModelConnection(model)).ok })),
      );
      if (cancelled) {
        return;
      }

      const updated = await recordTestResults(fresh);
      const next = toResults(models, updated);
      setResults((prev) => (sameResults(prev, next) ? prev : next));
    })();

    return () => {
      cancelled = true;
    };
  }, [models, focusKey]);

  const retest = useCallback(async () => {
    if (models.length === 0) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: `Testing ${models.length} models…` });
    const tested = await testAllModels(models);
    const fresh = tested.map(({ key, ok }) => ({ key, ok }));
    const cache = await recordTestResults(fresh);
    const next = toResults(models, cache);
    setResults((prev) => (sameResults(prev, next) ? prev : next));
    const okCount = fresh.filter((item) => item.ok).length;
    toast.style = okCount === models.length ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = okCount === models.length ? "All connections OK" : `${okCount}/${models.length} OK`;
  }, [models]);

  const testOne = useCallback(
    async (modelKey: string) => {
      const model = models.find((item) => item.key === modelKey);
      if (!model) {
        return;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: `Testing ${model.modelName}…` });
      const result = await testModelConnection(model);
      const cache = await recordTestResults([{ key: model.key, ok: result.ok }]);
      setResults((prev) => {
        const next = toResults(models, cache);
        return sameResults(prev, next) ? prev : next;
      });
      toast.style = result.ok ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = result.ok ? `${model.modelName}: OK` : `${model.modelName}: Failed`;
      toast.message = result.message;
    },
    [models],
  );

  return { results, retest, testOne };
}
