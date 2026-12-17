import { ActionPanel, Widget, getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";
import { loadModelCatalogSync } from "../config/providers";
import { testAllModels } from "../lib/test-connection";
import { getTestTTL, isStale, loadTestCache, recordTestResults, type TestCache } from "../storage/connection-tests";
import { aggregateByProvider, loadUsage, type UsageEntry } from "../storage/model-usage";
import type { ModelRef } from "../types";
import { buildWidgetPrimaryAction, type WidgetClickAction } from "../ui/widget-actions";

interface Stat {
  id: string;
  name: string;
  total: number;
  ok: number;
  stale: number;
  oldestTestAt?: number;
}

type SortBy = "recent" | "count" | "tokens" | "name" | "config";

interface WidgetPrefs {
  sortBy?: SortBy;
  clickAction?: WidgetClickAction;
}

function getSortBy(): SortBy {
  try {
    return getPreferenceValues<WidgetPrefs>().sortBy ?? "recent";
  } catch {
    return "recent";
  }
}

function getClickAction(): WidgetClickAction {
  try {
    return getPreferenceValues<WidgetPrefs>().clickAction ?? "none";
  } catch {
    return "none";
  }
}

function formatTestDate(timestamp: number): string {
  // "Dec 17" — spelled-out month avoids confusion with the "N/M" health fraction.
  return new Date(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function statFor(id: string, name: string, models: ModelRef[], cache: TestCache): Stat {
  let ok = 0;
  let stale = 0;
  let oldestTestAt: number | undefined;
  for (const model of models) {
    const entry = cache[model.key];
    if (!entry) {
      continue;
    }
    if (isStale(entry, getTestTTL())) {
      stale += 1;
    } else if (entry.ok) {
      ok += 1;
    }
    if (oldestTestAt === undefined || entry.testedAt < oldestTestAt) {
      oldestTestAt = entry.testedAt;
    }
  }
  return { id, name, total: models.length, ok, stale, oldestTestAt };
}

function buildStats(
  models: ModelRef[],
  cache: TestCache,
  usageByProvider: Record<string, UsageEntry>,
  sortBy: SortBy,
): Stat[] {
  const byProvider = new Map<string, ModelRef[]>();
  for (const model of models) {
    const list = byProvider.get(model.providerId) ?? [];
    list.push(model);
    byProvider.set(model.providerId, list);
  }
  const entries = [...byProvider.entries()];
  if (sortBy !== "config") {
    entries.sort((a, b) => {
      const aUsage = usageByProvider[a[0]];
      const bUsage = usageByProvider[b[0]];
      switch (sortBy) {
        case "count":
          return (bUsage?.count ?? 0) - (aUsage?.count ?? 0);
        case "tokens":
          return (bUsage?.totalTokens ?? 0) - (aUsage?.totalTokens ?? 0);
        case "name":
          return a[1][0].providerName.localeCompare(b[1][0].providerName);
        case "recent":
        default:
          // Most-recently-used first; never-used groups keep config order at the end.
          return (bUsage?.lastUsedAt ?? 0) - (aUsage?.lastUsedAt ?? 0);
      }
    });
  }
  const items: Stat[] = [];
  for (const [providerId, group] of entries) {
    items.push(statFor(providerId, group[0].providerName, group, cache));
  }
  return items;
}

async function loadStats(): Promise<Stat[]> {
  const catalog = loadModelCatalogSync();
  const [cache, usage] = await Promise.all([loadTestCache(), loadUsage()]);
  if (catalog.status !== "ready" || catalog.models.length === 0) {
    return [];
  }
  return buildStats(catalog.models, cache, aggregateByProvider(usage), getSortBy());
}

/** Test every model, write fresh results to the cache, and return rebuilt stats. No feedback APIs. */
async function retestAll(): Promise<Stat[]> {
  const catalog = loadModelCatalogSync();
  if (catalog.status !== "ready" || catalog.models.length === 0) {
    return [];
  }
  const tested = await testAllModels(catalog.models);
  const updatedCache = await recordTestResults(tested.map(({ key, ok }) => ({ key, ok })));
  const usage = await loadUsage();
  return buildStats(catalog.models, updatedCache, aggregateByProvider(usage), getSortBy());
}

export default function ModelStats() {
  const [stats, setStats] = useState<Stat[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadStats()
      .then((data) => {
        if (!cancelled) {
          setStats(data);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Runs inside an action — state updates repaint the card while it's visible.
  // Clearing items shows the EmptyState as a "testing" indicator; isLoading stays
  // false so Raycast doesn't freeze on the previous card.
  const testConnections = async () => {
    const previous = stats;
    setIsTesting(true);
    setStats([]);
    try {
      const next = await retestAll();
      setStats(next);
      setError(false);
    } catch {
      setStats(previous);
      setError(true);
    } finally {
      setIsTesting(false);
    }
  };

  const clickAction = getClickAction();
  const primaryAction = buildWidgetPrimaryAction(clickAction, () => void testConnections());
  const actions = primaryAction ? <ActionPanel>{primaryAction}</ActionPanel> : undefined;

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      <Widget.EmptyState
        title={isTesting ? "Testing connections…" : error ? "Couldn't load model status" : "No models yet"}
        subtitle={
          isTesting ? "Checking all models" : error ? "Check your config and retry" : "Add models in Manage Models"
        }
      />
      {stats.map((stat) => {
        const fraction = stat.total > 0 ? stat.ok / stat.total : 0;
        const date = stat.oldestTestAt === undefined ? "not tested" : formatTestDate(stat.oldestTestAt);
        const tooltip = `${stat.ok}/${stat.total} healthy · tested ${date}`;
        return (
          <Widget.Stats.Item
            key={stat.id}
            id={stat.id}
            title={stat.name}
            value={`${stat.ok}/${stat.total}`}
            fraction={fraction}
            isStale={stat.stale > 0}
            tooltip={tooltip}
          />
        );
      })}
    </Widget.Stats>
  );
}
