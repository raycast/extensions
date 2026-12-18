import { useCachedState } from "@raycast/utils";
import { useState } from "react";

const DEFAULT_GRID_COLUMNS = 5;
const NO_CACHE_KEY = "__grid-zoom.not-persisted__";

export interface GridZoomConfig {
  /** Starting column count and the reset target. */
  default: number;
  /** Cache key, or false to keep the value for this run only. */
  cache: string | false;
  /** Fixed allowed counts, e.g. [3, 5, 8]. Takes precedence over min/max. */
  steps?: readonly number[];
  /** Lowest count when `steps` is omitted. Defaults to 1. */
  min?: number;
  /** Highest count when `steps` is omitted. Defaults to 8. */
  max?: number;
}

export interface GridZoom {
  /** Current count, always one of `steps`. Pass to `<Grid columns>`. */
  columns: number;
  /** Reset target, snapped into `steps`. */
  default: number;
  /** Allowed counts, ascending. */
  steps: readonly number[];
  /** Writes a count, snapped to the nearest step. */
  setColumns: (columns: number) => void;
}

export function useGridZoom(config?: number | GridZoomConfig): GridZoom {
  const resolved: GridZoomConfig =
    typeof config === "number"
      ? { default: config, cache: false }
      : (config ?? { default: DEFAULT_GRID_COLUMNS, cache: false });

  const steps = resolveZoomSteps(resolved);

  // Both hooks always run to keep hook order stable. When `cache` is false
  // the cached setter is never called, so nothing is written to disk.
  const [memoryColumns, setMemoryColumns] = useState(resolved.default);
  const [cachedColumns, setCachedColumns] = useCachedState(
    resolved.cache === false ? NO_CACHE_KEY : resolved.cache,
    resolved.default,
  );

  const persists = resolved.cache !== false;
  const columns = persists ? cachedColumns : memoryColumns;

  const setColumns = (next: number) => {
    const snapped = nearestStep(steps, next);
    if (persists) {
      setCachedColumns(snapped);
    } else {
      setMemoryColumns(snapped);
    }
  };

  return {
    columns: nearestStep(steps, columns),
    default: nearestStep(steps, resolved.default),
    steps,
    setColumns,
  };
}

function resolveZoomSteps({ max, min, steps }: GridZoomConfig): number[] {
  const clamp = (value: number) => Math.min(8, Math.max(1, value));

  if (steps !== undefined) {
    const allowed = [...new Set(steps.map((step) => clamp(Math.round(step))))].sort((a, b) => a - b);

    if (allowed.length === 0) {
      throw new Error("Grid zoom config: `steps` must contain at least one value between 1 and 8.");
    }

    return allowed;
  }

  const low = clamp(min ?? 1);
  const high = clamp(max ?? 8);

  if (low > high) {
    throw new Error("Grid zoom config: `min` must not exceed `max`.");
  }

  return Array.from({ length: high - low + 1 }, (_, index) => low + index);
}

function nearestStep(steps: readonly number[], value: number): number {
  return steps.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best));
}
