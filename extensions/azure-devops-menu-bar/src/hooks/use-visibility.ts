import { Cache } from "@raycast/api";
import { useState } from "react";
import type { ReviewVisibility } from "../azure/reviews.ts";

const displayCache = new Cache();
const reviewVisibilityFilters = [
  {
    key: "includeDrafts",
    label: "Draft Pull Requests",
    cacheKey: "include-draft-pull-requests",
    showWhenEnabled: true,
  },
  {
    key: "includeApproved",
    label: "Pull Requests I Approved",
    cacheKey: "include-approved-pull-requests-v2",
    showWhenEnabled: true,
  },
  {
    key: "hideFailedChecks",
    label: "Pull Requests with Failed Required Checks",
    cacheKey: "hide-failed-required-checks",
    showWhenEnabled: false,
  },
] as const;

export function useReviewVisibility(readiness?: string, clearReadiness?: () => void) {
  const [saved, setSaved] = useState<ReviewVisibility>(() =>
    Object.fromEntries(
      reviewVisibilityFilters.map(({ key, cacheKey }) => {
        const value = displayCache.get(cacheKey);
        return [key, value === undefined ? key === "includeApproved" : value === "true"];
      }),
    ),
  );
  const visibility = {
    ...saved,
    includeDrafts: readiness ? readiness === "Draft" : saved.includeDrafts,
  };
  const toggles = reviewVisibilityFilters.map(({ key, label, cacheKey, showWhenEnabled }) => ({
    key,
    title: `${Boolean(visibility[key]) === showWhenEnabled ? "Hide" : "Show"} ${label}`,
    onAction: () => {
      const next = !visibility[key];
      displayCache.set(cacheKey, String(next));
      setSaved((previous) => ({ ...previous, [key]: next }));
      if (key === "includeDrafts" && readiness) clearReadiness?.();
    },
  }));
  return { visibility, toggles };
}

export function usePipelineVisibility() {
  const key = "include-approved-pipelines";
  const [includeApproved, setIncludeApproved] = useState(() => displayCache.get(key) !== "false");
  return {
    includeApproved,
    toggle: {
      key,
      title: `${includeApproved ? "Hide" : "Show"} Pipelines I Approved`,
      onAction: () => {
        displayCache.set(key, String(!includeApproved));
        setIncludeApproved(!includeApproved);
      },
    },
  };
}
