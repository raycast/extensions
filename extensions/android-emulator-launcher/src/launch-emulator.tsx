import {
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  openExtensionPreferences,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  focusAvdWindow,
  launchAvd,
  listAvds,
  listRunningAvds,
  parseFlags,
  resolveEmulatorPath,
  sortAvdsByRunning,
} from "./utils";
import type { RunningAvd } from "./utils";

interface ExtensionPreferences {
  emulatorPath?: string;
  defaultFlags?: string;
}

const LAST_LAUNCHED_STORAGE_KEY = "avd-last-launched-map";
const REFRESH_INTERVAL_MS = 4000;

async function readLastLaunchedMap(): Promise<Record<string, number>> {
  try {
    const raw = await LocalStorage.getItem<string>(LAST_LAUNCHED_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        result[key] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export default function LaunchEmulatorCommand() {
  const preferences = getPreferenceValues<ExtensionPreferences>();
  const emulatorPath = resolveEmulatorPath(preferences.emulatorPath);
  const rawFlags = preferences.defaultFlags?.trim() ?? "";

  const [avds, setAvds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastLaunched, setLastLaunched] = useState<Record<string, number>>({});
  const [running, setRunning] = useState<Record<string, RunningAvd>>({});
  const requestIdRef = useRef(0);

  const refresh = useCallback(
    async (mode: "initial" | "full" | "running" = "full") => {
      const requestId = ++requestIdRef.current;
      if (mode === "initial") {
        setIsLoading(true);
      }
      try {
        if (mode === "running") {
          const runningList = await listRunningAvds(emulatorPath);
          if (requestId !== requestIdRef.current) {
            return;
          }
          setRunning(Object.fromEntries(runningList.map((item) => [item.name, item])));
          setAvds((prev) => {
            const missing = runningList.map((item) => item.name).filter((name) => !prev.includes(name));
            return missing.length > 0 ? [...prev, ...missing] : prev;
          });
          return;
        }

        const [list, runningList, savedLastLaunched] = await Promise.all([
          listAvds(emulatorPath),
          listRunningAvds(emulatorPath),
          readLastLaunchedMap(),
        ]);
        if (requestId !== requestIdRef.current) {
          return;
        }

        // Also show an emulator that is running but is no longer returned by -list-avds.
        const allAvds = [...list];
        for (const item of runningList) {
          if (!allAvds.includes(item.name)) {
            allAvds.push(item.name);
          }
        }

        setAvds(allAvds);
        setLastLaunched(savedLastLaunched);
        setRunning(Object.fromEntries(runningList.map((item) => [item.name, item])));
        setError(null);
      } catch (err) {
        if (requestId === requestIdRef.current && mode !== "running") {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (requestId === requestIdRef.current && mode === "initial") {
          setIsLoading(false);
        }
      }
    },
    [emulatorPath],
  );

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      await refresh("initial");
      while (!cancelled) {
        await new Promise<void>((resolve) => {
          timer = setTimeout(resolve, REFRESH_INTERVAL_MS);
        });
        if (cancelled) {
          break;
        }
        await refresh("running");
      }
    }

    void poll();
    return () => {
      cancelled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      requestIdRef.current += 1;
    };
  }, [refresh]);

  const runningNames = useMemo(() => new Set(Object.keys(running)), [running]);
  const displayAvds = useMemo(
    () => sortAvdsByRunning(avds, lastLaunched, runningNames),
    [avds, lastLaunched, runningNames],
  );

  async function handleLaunch(avdName: string) {
    try {
      const flags = parseFlags(rawFlags);
      await launchAvd(emulatorPath, avdName, flags);
      const nextMap = { ...lastLaunched, [avdName]: Date.now() };
      await LocalStorage.setItem(LAST_LAUNCHED_STORAGE_KEY, JSON.stringify(nextMap));
      setLastLaunched(nextMap);
      await showHUD(`Starting ${avdName}...`);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Failed to launch ${avdName}`,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function handleFocus(target: RunningAvd) {
    try {
      await closeMainWindow({ clearRootSearch: true });
      await focusAvdWindow(target);
      await showHUD(`Switched to ${target.name}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await showHUD(`Failed to switch to ${target.name}: ${message}`);
    }
  }

  const emptyViewActions = (
    <ActionPanel>
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => void refresh("full")}
      />
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Android AVDs...">
      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Load AVDs"
          description={error}
          actions={emptyViewActions}
        />
      ) : !isLoading && avds.length === 0 ? (
        <List.EmptyView
          icon={Icon.Mobile}
          title="No AVDs Found"
          description="No emulators returned by emulator -list-avds."
          actions={emptyViewActions}
        />
      ) : (
        displayAvds.map((avd) => {
          const runningInfo = running[avd];
          return (
            <List.Item
              key={avd}
              title={avd}
              subtitle={runningInfo?.serial}
              icon={runningInfo ? { source: Icon.Desktop, tintColor: Color.Green } : Icon.Mobile}
              accessories={runningInfo ? [{ tag: { value: "Running", color: Color.Green } }] : undefined}
              actions={
                <ActionPanel>
                  {runningInfo ? (
                    <Action
                      title="Switch to Emulator Window"
                      icon={Icon.Window}
                      onAction={() => handleFocus(runningInfo)}
                    />
                  ) : (
                    <Action title="Launch Emulator" icon={Icon.Play} onAction={() => handleLaunch(avd)} />
                  )}
                  <ActionPanel.Section>
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={() => void refresh("full")}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
