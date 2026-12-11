import { environment, getPreferenceValues, open } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Review } from "../azure/reviews.ts";
import { demoSnapshot } from "../demo.ts";
import { acknowledgeNewReviews, expireNewReviews, readCachedSnapshot, refresh, type Result } from "../monitor.ts";
import { notify } from "../refresh-feedback.ts";

function readMonitorSnapshot(): Result {
  if (environment.isDevelopment && demoSnapshot) return { snapshot: demoSnapshot };
  try {
    return readCachedSnapshot(environment.supportPath, getPreferenceValues<Preferences>());
  } catch {
    return { problem: "Could not load Extension Preferences." };
  }
}

export function useMonitor(mode: "view" | "menu" | "background" = "view") {
  const [result, setResult] = useState<Result>(() => (mode === "view" ? {} : readMonitorSnapshot()));
  const active = useRef(false);
  const automatic = useRef(true);
  const openedReviews = useRef(new Set<string>());
  const visibleResult = useCallback((next: Result): Result => {
    if (!next.snapshot) return next;
    const snapshot = openedReviews.current.size
      ? {
          ...next.snapshot,
          newReviewKeys: next.snapshot.newReviewKeys?.filter((key) => !openedReviews.current.has(key)),
        }
      : next.snapshot;
    return { ...next, snapshot: expireNewReviews(snapshot) };
  }, []);
  useEffect(() => {
    if (mode === "background") return;
    const deadlines = Object.values(result.snapshot?.newReviewExpires ?? {});
    if (!deadlines.length) return;
    const timer = setTimeout(
      () => setResult((current) => visibleResult(current)),
      Math.max(0, Math.min(...deadlines) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [result.snapshot, mode, visibleResult]);
  const { isLoading: loading, revalidate } = usePromise(
    async (currentMode: typeof mode): Promise<Result> => {
      const started = Date.now();
      active.current = true;
      const scheduled = automatic.current && currentMode === "background";
      automatic.current = false;
      try {
        if (environment.isDevelopment && demoSnapshot) {
          return { snapshot: demoSnapshot };
        }
        if (currentMode === "menu") {
          const observed = await acknowledgeNewReviews(environment.supportPath, getPreferenceValues<Preferences>());
          if (observed.problem) return observed;
          if (observed.snapshot) setResult(visibleResult(observed));
        }
        const next = await refresh(environment.supportPath, getPreferenceValues<Preferences>(), scheduled, {
          onCached: (snapshot) => setResult(visibleResult({ snapshot })),
          reuseOverlappingRefresh: currentMode !== "view",
          reuseOverlappingRefreshSince: currentMode === "menu" ? started : undefined,
          observeNewReviews: currentMode === "menu",
        });
        if (next.events?.length) {
          try {
            await notify(next.events, currentMode);
          } catch {
            return { ...next, problem: "This Raycast session could not display the event notification." };
          }
        }
        return next;
      } catch {
        return { problem: "Could not load Extension Preferences or finish the refresh." };
      } finally {
        active.current = false;
      }
    },
    [mode],
    { onData: (next) => setResult(visibleResult(next)) },
  );
  const run = useCallback(() => {
    if (!active.current) return revalidate();
  }, [revalidate]);
  async function markReviewOpened(key: string) {
    openedReviews.current.add(key);
    setResult((current) => visibleResult(current));
    if (environment.isDevelopment && demoSnapshot) return;
    try {
      const saved = await acknowledgeNewReviews(environment.supportPath, getPreferenceValues<Preferences>(), key);
      if (saved.problem) throw new Error(saved.problem);
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Save NEW Badge" });
    }
  }
  async function openReview(review: Pick<Review, "key" | "url">) {
    try {
      await open(review.url);
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Open Pull Request" });
      return;
    }
    await markReviewOpened(review.key);
  }
  return { ...result, loading, run, openReview, markReviewOpened };
}
