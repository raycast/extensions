import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { testAllModels, testModelConnection, type ConnectionResult } from "../lib/test-connection";
import { deleteTestResults, getTestTTL, isStale, loadTestCache, recordTestResults } from "../storage/connection-tests";
import type { ModelRef } from "../types";

/**
 * Manages connection-test results for a model list: restores valid cached results,
 * auto-tests stale models on mount, and exposes manual single/all test actions.
 */
export function useModelTesting(models: ModelRef[]) {
  const [testResults, setTestResults] = useState<Record<string, ConnectionResult>>({});
  const epochs = useRef(new Map<string, number>());

  const invalidate = useCallback(async (keys: string[]) => {
    for (const key of keys) {
      epochs.current.set(key, (epochs.current.get(key) ?? 0) + 1);
    }
    setTestResults((prev) => {
      const next = { ...prev };
      for (const key of keys) delete next[key];
      return next;
    });
    await deleteTestResults(keys);
  }, []);

  const testModel = useCallback(async (model: ModelRef) => {
    const epoch = epochs.current.get(model.key);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Testing ${model.modelName}…` });
    const result = await testModelConnection(model);
    if (epoch !== epochs.current.get(model.key)) {
      await toast.hide();
      return;
    }
    try {
      await recordTestResults([{ key: model.key, ok: result.ok }]);
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "Could Not Save Connection Result" });
      return;
    }
    if (epoch !== epochs.current.get(model.key)) {
      await toast.hide();
      return;
    }
    setTestResults((prev) => ({ ...prev, [model.key]: result }));
    toast.style = result.ok ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = result.ok ? `${model.modelName}: OK` : `${model.modelName}: Failed`;
    toast.message = result.message;
  }, []);

  const testAll = useCallback(async () => {
    if (models.length === 0) {
      return;
    }
    const started = new Map(epochs.current);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Testing 0/${models.length} models…` });
    let done = 0;
    const results = await testAllModels(models, ({ key, result }) => {
      done += 1;
      if (started.get(key) === epochs.current.get(key)) {
        setTestResults((prev) => ({ ...prev, [key]: result }));
      }
      toast.title = `Testing ${done}/${models.length} models…`;
    });
    const current = results.filter(({ key }) => started.get(key) === epochs.current.get(key));
    try {
      if (current.length > 0) await recordTestResults(current);
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "Could Not Save Connection Results" });
      return;
    }
    if (current.length !== results.length) {
      await toast.hide();
      return;
    }
    const okCount = results.filter((r) => r.ok).length;
    toast.style = okCount === models.length ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = okCount === models.length ? "All connections OK" : `${okCount}/${models.length} OK`;
  }, [models]);

  // On entry: show cached results, auto-test only models whose cache is older
  // than the TTL. Manual test actions stay available.
  useEffect(() => {
    if (models.length === 0) {
      return;
    }
    let cancelled = false;
    const started = new Map(epochs.current);
    const isCurrent = (key: string) => !cancelled && started.get(key) === epochs.current.get(key);
    void (async () => {
      const cache = await loadTestCache();
      if (cancelled) {
        return;
      }
      const restored: Record<string, ConnectionResult> = {};
      const staleModels: ModelRef[] = [];
      for (const model of models) {
        if (!isCurrent(model.key)) continue;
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
      setTestResults(restored);
      await Promise.all(
        staleModels.map(async (model) => {
          const result = await testModelConnection(model);
          if (!isCurrent(model.key)) {
            return;
          }
          setTestResults((prev) => ({ ...prev, [model.key]: result }));
          await recordTestResults([{ key: model.key, ok: result.ok }]);
        }),
      );
    })().catch((error: unknown) => {
      if (!cancelled) void showFailureToast(error, { title: "Could Not Save Connection Results" });
    });
    return () => {
      cancelled = true;
    };
  }, [models]);

  return { testResults, testModel, testAll, invalidate };
}
