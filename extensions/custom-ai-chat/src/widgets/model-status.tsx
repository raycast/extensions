import { Action, Color, ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { loadModelCatalogSync } from "../config/providers";
import { testAllModels } from "../lib/test-connection";
import { getTestTTL, isStale, loadTestCache, recordTestResults, type TestCache } from "../storage/connection-tests";
import { formatCompact } from "../lib/format";
import { loadUsage } from "../storage/model-usage";
import type { ModelRef } from "../types";
import { buildWidgetPrimaryAction, type WidgetClickAction } from "../ui/widget-actions";

interface Availability {
  total: number;
  ok: number;
  stale: number;
  requests: number;
  tokens: number;
}

function getPrefs(): Partial<Preferences.Widgets.ModelStatus> {
  try {
    return getPreferenceValues<Preferences.Widgets.ModelStatus>();
  } catch {
    return {};
  }
}

function computeStats(
  cache: TestCache,
  models: ModelRef[],
  usage: Awaited<ReturnType<typeof loadUsage>>,
): Availability {
  let ok = 0;
  let stale = 0;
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
  }
  let requests = 0;
  let tokens = 0;
  for (const entry of Object.values(usage)) {
    requests += entry.count;
    tokens += entry.totalTokens;
  }
  return { total: models.length, ok, stale, requests, tokens };
}

async function loadAvailability(): Promise<Availability> {
  const catalog = loadModelCatalogSync();
  const [cache, usage] = await Promise.all([loadTestCache(), loadUsage()]);
  const models = catalog.status === "ready" ? catalog.models : [];
  return computeStats(cache, models, usage);
}

async function testAllConnections(): Promise<void> {
  const catalog = loadModelCatalogSync();
  if (catalog.status !== "ready" || catalog.models.length === 0) {
    return;
  }
  const tested = await testAllModels(catalog.models);
  await recordTestResults(tested.map(({ key, ok }) => ({ key, ok })));
}

export default function ModelStatus() {
  const prefs = getPrefs();
  const content = prefs.overviewContent ?? "all";
  const clickAction: WidgetClickAction = prefs.clickAction ?? "none";

  const { data, isLoading, error, revalidate } = usePromise(loadAvailability, []);
  const [isTesting, setIsTesting] = useState(false);

  const testConnections = async () => {
    setIsTesting(true);
    try {
      await testAllConnections();
      await revalidate();
    } catch (error) {
      // Don't silently swallow a failed save — surface it to the user.
      await showFailureToast(error, { title: "Failed to refresh connection status" });
    } finally {
      setIsTesting(false);
    }
  };

  const total = data?.total ?? 0;
  const ok = data?.ok ?? 0;
  const stale = data?.stale ?? 0;
  const requests = data?.requests ?? 0;
  const tokens = data?.tokens ?? 0;
  const fraction = total > 0 ? ok / total : 0;
  const title = "Custom AI Chat";
  const unavailable = total - ok;
  const value = total === 0 ? "No models yet" : `${ok} / ${total} available`;
  const requestLabel = requests === 1 ? "request" : "requests";

  let subtitle: string | undefined;
  if (total === 0) {
    subtitle = "Configure in Manage Models";
  } else {
    switch (content) {
      case "tokens":
        subtitle = `${formatCompact(tokens)} tokens`;
        break;
      case "requests":
        subtitle = `${formatCompact(requests)} ${requestLabel}`;
        break;
      case "none":
        subtitle = undefined;
        break;
      case "all":
      default:
        subtitle = `${formatCompact(tokens)} tok · ${formatCompact(requests)} req`;
    }
  }

  const primaryAction = buildWidgetPrimaryAction(clickAction, () => void testConnections());
  // Always offer a way out of an error state, regardless of the click preference.
  const actions = error ? (
    <ActionPanel>
      <Action
        title="Retry"
        icon={Icon.ArrowClockwise}
        onAction={async () => {
          try {
            await revalidate();
          } catch (error) {
            await showFailureToast(error, { title: "Failed to retry" });
          }
        }}
      />
    </ActionPanel>
  ) : primaryAction ? (
    <ActionPanel>{primaryAction}</ActionPanel>
  ) : undefined;

  return (
    <Widget.Gauges isLoading={isLoading} variant="ring" actions={actions}>
      <Widget.EmptyState
        title={isTesting ? "Testing connections…" : error ? "Couldn't load model status" : "No models yet"}
        subtitle={
          isTesting ? "Checking all models" : error ? "Check your config and retry" : "Add models in Manage Models"
        }
      />
      {data && !isTesting && (
        <Widget.Gauges.Item
          id="availability"
          title={title}
          subtitle={subtitle}
          icon={{ source: "icon.png", tintColor: Color.PrimaryText }}
          value={value}
          fraction={fraction}
          isStale={stale > 0}
          tooltip={`${ok} available · ${unavailable} unavailable\n${tokens.toLocaleString("en-US")} tokens · ${requests.toLocaleString("en-US")} ${requestLabel}`}
        />
      )}
    </Widget.Gauges>
  );
}
