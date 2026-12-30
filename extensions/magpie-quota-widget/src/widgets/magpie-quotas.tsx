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

interface WidgetState {
  snapshot: MagpieSnapshot | null;
  icons: Map<string, Image.ImageLike>;
  isLoading: boolean;
}

const ICON_LOAD_TIMEOUT_MS = 5_000;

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
  const [state, setState] = useState<WidgetState>({
    snapshot: null,
    icons: new Map(),
    isLoading: true,
  });

  const mountedRef = useRef(true);
  const sessionRef = useRef(0);
  const runIdRef = useRef(0);
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const cancelRetryRef = useRef<(() => void) | undefined>(undefined);
  const cancelIconWaitRef = useRef<(() => void) | undefined>(undefined);

  const waitForRetry = useCallback((ms: number): Promise<boolean> => {
    cancelRetryRef.current?.();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        cancelRetryRef.current = undefined;
        resolve(true);
      }, ms);
      cancelRetryRef.current = () => {
        clearTimeout(timer);
        cancelRetryRef.current = undefined;
        resolve(false);
      };
    });
  }, []);

  const resolveIconsBounded = useCallback(
    (
      items: ProviderQuotaItem[],
      runId: number,
    ): Promise<Map<string, Image.ImageLike>> => {
      cancelIconWaitRef.current?.();
      if (items.length === 0) return Promise.resolve(new Map());

      return new Promise((resolve) => {
        let settled = false;
        const finish = (result: Map<string, Image.ImageLike>) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          cancelIconWaitRef.current = undefined;
          resolve(result);
        };

        // Never let a stalled binary read or cache write hit Raycast's 30s widget timeout.
        const timer = setTimeout(() => finish(new Map()), ICON_LOAD_TIMEOUT_MS);
        cancelIconWaitRef.current = () => finish(new Map());

        resolveProviderIcons(items)
          .then((result) => {
            if (!settled) {
              finish(result);
            } else if (mountedRef.current && runId === runIdRef.current) {
              setState((prev) => ({ ...prev, icons: result }));
            }
          })
          .catch(() => {
            finish(new Map());
          });
      });
    },
    [],
  );

  const reload = useCallback(async () => {
    if (inFlightRef.current) {
      queuedRef.current = true;
      return;
    }
    inFlightRef.current = true;
    const session = sessionRef.current;

    try {
      do {
        queuedRef.current = false;
        const runId = ++runIdRef.current;
        let retried = false;
        let next = readQuotas(displayMode);
        // Wait for the single partial-write retry before finishing loading so
        // background refreshes do not save a transient read error.
        if (next.needsRetry) {
          retried = true;
          const shouldRetry = await waitForRetry(500);
          if (
            !shouldRetry ||
            !mountedRef.current ||
            session !== sessionRef.current
          ) {
            return;
          }
          queuedRef.current = false;
          next = readQuotas(displayMode);
        }

        const prevIconKeys = new Map(
          next.items.map((item) => [item.id, item.iconKey]),
        );
        let resolvedIcons = await resolveIconsBounded(next.items, runId);

        if (!mountedRef.current || session !== sessionRef.current) return;

        // If files changed while icons loaded, re-read before marking
        // isLoading=false so background refreshes never save a stale account.
        if (queuedRef.current) {
          queuedRef.current = false;
          next = readQuotas(displayMode);
          if (next.needsRetry && !retried) {
            const shouldRetry = await waitForRetry(500);
            if (
              !shouldRetry ||
              !mountedRef.current ||
              session !== sessionRef.current
            ) {
              return;
            }
            queuedRef.current = false;
            next = readQuotas(displayMode);
          }
          if (
            next.items.some(
              (item) =>
                !resolvedIcons.has(item.id) ||
                prevIconKeys.get(item.id) !== item.iconKey,
            )
          ) {
            const iconRunId = ++runIdRef.current;
            resolvedIcons = await resolveIconsBounded(next.items, iconRunId);
            if (!mountedRef.current || session !== sessionRef.current) return;
            if (queuedRef.current) {
              queuedRef.current = false;
              next = readQuotas(displayMode);
            }
          }
        }

        setState({ snapshot: next, icons: resolvedIcons, isLoading: false });
      } while (
        queuedRef.current &&
        mountedRef.current &&
        session === sessionRef.current
      );
    } catch {
      if (mountedRef.current && session === sessionRef.current) {
        setState((prev) => ({ ...prev, isLoading: false }));
      }
    } finally {
      if (session === sessionRef.current) {
        inFlightRef.current = false;
      }
    }
  }, [displayMode, readQuotas, resolveIconsBounded, waitForRetry]);

  useEffect(() => {
    mountedRef.current = true;
    void reload();

    const watchers: fs.FSWatcher[] = [];
    let debounceTimer: NodeJS.Timeout | undefined;

    const scheduleReload = () => {
      if (inFlightRef.current) {
        queuedRef.current = true;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void reload();
      }, 300);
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

    const pollTimer = setInterval(() => {
      void reload();
    }, 15_000);

    return () => {
      mountedRef.current = false;
      sessionRef.current++;
      inFlightRef.current = false;
      queuedRef.current = false;
      cancelRetryRef.current?.();
      cancelIconWaitRef.current?.();
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(pollTimer);
      for (const watcher of watchers) {
        watcher.close();
      }
    };
  }, [reload]);

  const { snapshot, icons, isLoading } = state;
  const items = snapshot?.items ?? [];

  return (
    <Widget.Gauges
      isLoading={isLoading}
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
      ) : (
        <Widget.EmptyState
          title="No connected providers"
          subtitle="Enable a provider in Magpie"
        />
      )}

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
