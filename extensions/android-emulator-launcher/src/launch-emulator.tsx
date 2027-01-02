import {
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { showFailureToast, useLocalStorage } from "@raycast/utils";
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

const LAST_LAUNCHED_STORAGE_KEY = "avd-last-launched-map";
const REFRESH_INTERVAL_MS = 4000;

export default function LaunchEmulatorCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const emulatorPath = resolveEmulatorPath(preferences.emulatorPath);
  const rawFlags = preferences.defaultFlags?.trim() ?? "";

  const [avds, setAvds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const {
    value: lastLaunched = {},
    setValue: setLastLaunched,
    isLoading: isLoadingHistory,
  } = useLocalStorage<Record<string, number>>(LAST_LAUNCHED_STORAGE_KEY, {});
  const [running, setRunning] = useState<Record<string, RunningAvd>>({});
  const fullRequestIdRef = useRef(0);
  const runningRequestIdRef = useRef(0);
  const fullInFlightRef = useRef(false);

  const refresh = useCallback(
    async (mode: "initial" | "full" | "running" = "full") => {
      if (mode === "running") {
        if (fullInFlightRef.current) {
          return;
        }
        const requestId = ++runningRequestIdRef.current;
        try {
          const runningList = await listRunningAvds(emulatorPath);
          if (requestId !== runningRequestIdRef.current || fullInFlightRef.current) {
            return;
          }
          setRunning(Object.fromEntries(runningList.map((item) => [item.name, item])));
          setAvds((prev) => {
            const missing = runningList.map((item) => item.name).filter((name) => !prev.includes(name));
            return missing.length > 0 ? [...prev, ...missing] : prev;
          });
        } catch {
          // Background polling errors are ignored so existing list state stays intact.
        }
        return;
      }

      const requestId = ++fullRequestIdRef.current;
      fullInFlightRef.current = true;
      setIsLoading(true);
      try {
        const [list, runningList] = await Promise.all([listAvds(emulatorPath), listRunningAvds(emulatorPath)]);
        if (requestId !== fullRequestIdRef.current) {
          return;
        }

        // Invalidate any older in-flight running poll so it cannot overwrite fresh state.
        runningRequestIdRef.current += 1;

        // Also show an emulator that is running but is no longer returned by -list-avds.
        const allAvds = [...list];
        for (const item of runningList) {
          if (!allAvds.includes(item.name)) {
            allAvds.push(item.name);
          }
        }

        setAvds(allAvds);
        setRunning(Object.fromEntries(runningList.map((item) => [item.name, item])));
        setError(null);
      } catch (err) {
        if (requestId === fullRequestIdRef.current) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (requestId === fullRequestIdRef.current) {
          fullInFlightRef.current = false;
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
      fullRequestIdRef.current += 1;
      runningRequestIdRef.current += 1;
      fullInFlightRef.current = false;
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
      await setLastLaunched({ ...lastLaunched, [avdName]: Date.now() });
      await showHUD(`Starting ${avdName}...`);
    } catch (err) {
      await showFailureToast(err, { title: `Failed to launch ${avdName}` });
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
    <List isLoading={isLoading || isLoadingHistory} searchBarPlaceholder="Search Android AVDs...">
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
