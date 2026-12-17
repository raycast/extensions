import { showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { testAllModels, testModelConnection, type ConnectionResult } from "../lib/test-connection";
import { getTestTTL, isStale, loadTestCache, recordTestResults } from "../storage/connection-tests";
import type { ModelRef } from "../types";

/**
 * Manages connection-test results for a model list: restores valid cached results,
 * auto-tests stale models on mount, and exposes manual single/all test actions.
 */
export function useModelTesting(models: ModelRef[]) {
  const [testResults, setTestResults] = useState<Record<string, ConnectionResult>>({});
  const initializedRef = useRef(false);

  const testModel = useCallback(async (model: ModelRef) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Testing ${model.modelName}…` });
    const result = await testModelConnection(model);
    setTestResults((prev) => ({ ...prev, [model.key]: result }));
    await recordTestResults([{ key: model.key, ok: result.ok }]);
    toast.style = result.ok ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = result.ok ? `${model.modelName}: OK` : `${model.modelName}: Failed`;
    toast.message = result.message;
  }, []);

  const testAll = useCallback(async () => {
    if (models.length === 0) {
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: `Testing 0/${models.length} models…` });
    let done = 0;
    const results = await testAllModels(models, ({ key, ok, result }) => {
      done += 1;
      setTestResults((prev) => ({ ...prev, [key]: result }));
      void recordTestResults([{ key, ok }]);
      toast.title = `Testing ${done}/${models.length} models…`;
    });
    const okCount = results.filter((r) => r.ok).length;
    toast.style = okCount === models.length ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = okCount === models.length ? "All connections OK" : `${okCount}/${models.length} OK`;
  }, [models]);

  // On entry: show cached results, auto-test only models whose cache is older
  // than the TTL. Manual test actions stay available.
  useEffect(() => {
    if (models.length === 0 || initializedRef.current) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const cache = await loadTestCache();
      if (cancelled) {
        return;
      }
      // Mark initialized only after a successful load. If this effect was torn
      // down because the async catalog replaced the sync snapshot, keep the
      // guard clear so the re-run actually performs the tests.
      initializedRef.current = true;
      const restored: Record<string, ConnectionResult> = {};
      const staleModels: ModelRef[] = [];
      for (const model of models) {
        const entry = cache[model.key];
        if (!isStale(entry, getTestTTL()) && entry) {
          restored[model.key] = {
            ok: entry.ok,
            message: entry.ok ? "Connection OK" : "Connection failed",
          };
        } else {
          staleModels.push(model);
        }
      }
      if (Object.keys(restored).length > 0) {
        setTestResults(restored);
      }
      await Promise.all(
        staleModels.map(async (model) => {
          const result = await testModelConnection(model);
          if (cancelled) {
            return;
          }
          setTestResults((prev) => ({ ...prev, [model.key]: result }));
          await recordTestResults([{ key: model.key, ok: result.ok }]);
        }),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [models]);

  return { testResults, testModel, testAll };
}
