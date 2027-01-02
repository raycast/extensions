import { Action, Icon, LocalStorage, Toast, showToast, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { makeZone, type State } from "./model.mts";
import { loadReadings, modeKey } from "./checks.mts";

const desktop = join(homedir(), "Desktop", "Reset Countdown.app");
export function desktopAction() {
  return existsSync(desktop) ? (
    <Action.Open
      title="Open Desktop Countdown"
      icon={Icon.Window}
      target={desktop}
      shortcut={Keyboard.Shortcut.Common.Open}
    />
  ) : null;
}

export function useClocks(p: ExtensionPreferences) {
  const signature = JSON.stringify(p);
  const [now, setNow] = useState(Date.now);
  const [data, setData] = useState<State>({});
  const [ends, setEnds] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const prefs: ExtensionPreferences = JSON.parse(signature);
    let closed = false;
    let running = false;
    async function check(initial = false) {
      if (running) return;
      running = true;
      try {
        const result = await loadReadings(
          prefs,
          LocalStorage,
          false,
          initial
            ? (cached, mode) => {
                if (closed) return;
                setData(cached);
                setEnds(mode);
              }
            : undefined,
        );
        if (!closed) setData(result.state);
      } catch {
        if (!closed)
          setData((previous) =>
            Object.fromEntries(
              Object.entries(previous).map(([key, source]) => [key, { ...source, issue: "Refresh unavailable" }]),
            ),
          );
      } finally {
        running = false;
        if (!closed) {
          setNow(Date.now());
          // Raycast may stop a background run on its first non-loading render.
          if (initial) setLoading(false);
        }
      }
    }
    setLoading(true);
    void check(true);
    const poller = setInterval(() => void check(), 30_000);
    return () => {
      closed = true;
      clearInterval(poller);
    };
  }, [signature]);

  async function switchMode() {
    await LocalStorage.setItem(modeKey, !ends);
    setNow(Date.now());
    setEnds(!ends);
  }

  async function manualRefresh() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking usage" });
    try {
      const { state, outcome } = await loadReadings(p, LocalStorage, true);
      if (outcome === "busy" || outcome === "cached") {
        toast.style = Toast.Style.Failure;
        toast.title = "Usage check already in progress";
        toast.message = "Try again in a few seconds.";
        return;
      }
      setData(state);
      setNow(Date.now());
      if (outcome === "updated") {
        toast.style = Toast.Style.Success;
        toast.title = "Usage updated";
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = outcome === "disabled" ? "No enabled providers" : "Some readings unavailable";
        toast.message =
          outcome === "disabled"
            ? "Enable a provider in extension settings."
            : "Check View Reset Times for the last readings.";
      }
    } catch {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not check usage";
    }
  }
  return { p, data, zone: makeZone(p), now, loading, ends, switchMode, manualRefresh };
}
export type Clock = ReturnType<typeof useClocks>;
