import {
  Action,
  ActionPanel,
  Color,
  Icon,
  type Image,
  Widget,
  getPreferenceValues,
} from "@raycast/api";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { useCallback, useEffect, useRef, useState } from "react";

import { resolveProviderIcons } from "../lib/icons";
import {
  MAGPIE_CACHE_DIR,
  MAGPIE_CONFIG_DIR,
  type MagpieSnapshot,
  type ProviderQuotaItem,
  type QuotaDisplayMode,
  createQuotaReader,
} from "../lib/magpie";

function getGaugeColor(item: ProviderQuotaItem): Color {
  if (item.isStale) return Color.SecondaryText;
  if (item.kind === "balance") {
    return item.isZeroBalance ? Color.Red : Color.SecondaryText;
  }
  if (item.remainingFraction === undefined) return Color.SecondaryText;
  if (item.remainingFraction <= 0.1) return Color.Red;
  if (item.remainingFraction <= 0.3) return Color.Orange;
  return Color.Green;
}

function openMagpieApp(): Promise<void> {
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA ?? "";
    const exePath = path.join(localAppData, "Programs", "magpie", "magpie.exe");
    const target = fs.existsSync(exePath) ? exePath : "magpie";
    return new Promise((resolve, reject) => {
      const child = spawn(target, [], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      child.once("error", (err) =>
        reject(new Error(`Could not open Magpie: ${err.message}`)),
      );
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
  }

  if (process.platform === "darwin") {
    return new Promise((resolve, reject) => {
      const child = spawn("open", ["-a", "Magpie"], {
        stdio: "ignore",
      });
      child.once("error", (err) =>
        reject(new Error(`Could not open Magpie: ${err.message}`)),
      );
      child.once("close", (code) => {
        if (code === 0) resolve();
        else
          reject(
            new Error("Could not open Magpie. Make sure Magpie is installed."),
          );
      });
    });
  }

  return Promise.reject(
    new Error("Opening Magpie is only supported on Windows and macOS."),
  );
}

export default function MagpieQuotasWidget() {
  const preferences = getPreferenceValues<Preferences.Widgets.MagpieQuotas>();
  const displayMode: QuotaDisplayMode =
    preferences.quotaDisplayMode === "used" ? "used" : "remaining";

  const [readQuotas] = useState(createQuotaReader);
  const [snapshot, setSnapshot] = useState<MagpieSnapshot | null>(null);
  const [icons, setIcons] = useState(new Map<string, Image.ImageLike>());
  const retryTimer = useRef<NodeJS.Timeout | undefined>(undefined);

  const reload = useCallback(() => {
    clearTimeout(retryTimer.current);
    const refresh = () => {
      const next = readQuotas(displayMode);
      setSnapshot(next);
      return next;
    };
    // Retry a partial write once, then let the normal watcher and poll take over.
    if (refresh().needsRetry) retryTimer.current = setTimeout(refresh, 500);
  }, [displayMode, readQuotas]);

  useEffect(() => {
    if (!snapshot?.items.length) return;
    let cancelled = false;
    // Quotas can render immediately, even on the first icon cache build.
    resolveProviderIcons(snapshot.items)
      .then((result) => {
        if (!cancelled) setIcons(result);
      })
      .catch(() => {
        if (!cancelled) setIcons(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot]);

  useEffect(() => {
    reload();

    const watchers: fs.FSWatcher[] = [];
    let debounceTimer: NodeJS.Timeout | undefined;

    const scheduleReload = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(reload, 300);
    };

    const watchDirs: Array<{ dir: string; files: Set<string> }> = [
      {
        dir: MAGPIE_CONFIG_DIR,
        files: new Set(["quotas.json", "providers.json"]),
      },
      { dir: MAGPIE_CACHE_DIR, files: new Set(["providers-state.json"]) },
    ];

    for (const { dir, files } of watchDirs) {
      if (!fs.existsSync(dir)) continue;
      try {
        const watcher = fs.watch(dir, (_eventType, filename) => {
          if (!filename || files.has(String(filename))) {
            scheduleReload();
          }
        });
        watchers.push(watcher);
      } catch {
        // Ignore watch errors; periodic refresh below keeps the card updated while visible.
      }
    }

    const pollTimer = setInterval(reload, 15_000);

    return () => {
      clearTimeout(retryTimer.current);
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(pollTimer);
      for (const watcher of watchers) {
        watcher.close();
      }
    };
  }, [reload]);

  const items = snapshot?.items ?? [];

  return (
    <Widget.Gauges
      isLoading={!snapshot}
      variant={Widget.Gauges.Variant.Ring}
      actions={
        <ActionPanel>
          <Action
            title="Refresh Quotas"
            icon={Icon.ArrowClockwise}
            onAction={reload}
          />
          <Action
            title="Open Magpie"
            icon={Icon.AppWindow}
            onAction={openMagpieApp}
          />
        </ActionPanel>
      }
    >
      {snapshot?.error ? (
        <Widget.EmptyState
          title="Couldn't load Magpie quotas"
          subtitle={snapshot.error}
        />
      ) : snapshot && !snapshot.hasConfigDir ? (
        <Widget.EmptyState
          title="Magpie not found"
          subtitle="Connect a provider in Magpie first"
        />
      ) : items.length === 0 ? (
        <Widget.EmptyState
          title="No connected providers"
          subtitle="Enable a provider in Magpie"
        />
      ) : null}

      {items.map((item) => (
        <Widget.Gauges.Item
          key={item.id}
          id={item.id}
          title={item.name}
          subtitle={item.name}
          icon={icons.get(item.id) ?? Icon.Plug}
          fraction={item.fraction}
          value={item.value}
          color={getGaugeColor(item)}
          isStale={item.isStale}
          tooltip={item.tooltip}
        />
      ))}
    </Widget.Gauges>
  );
}
