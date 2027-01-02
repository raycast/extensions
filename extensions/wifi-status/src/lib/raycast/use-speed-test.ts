import { Alert, confirmAlert } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeedProgress } from "../speedtest";
import type { SpeedResult } from "../types";
import { metered, quickReadings, runSpeedTest } from "./speed";
import { meteredPrompt } from "../speed-model";
import { loadSpeedResults } from "./storage";
import { pauseMonitor } from "./use-monitor";

export type SpeedState =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "running"; progress: SpeedProgress }
  | { kind: "done"; result: SpeedResult }
  | { kind: "canceled"; early: boolean }
  | { kind: "error"; message: string };

/**
 * The speed test inside the main view: Enter on Speed starts it, the same detail pane shows the live gauges and
 * then the result (only while you are on the network it ran on). The live measurements pause during the test (their pings would add traffic to the test,
 * and loaded latency would land in the history). Leaving the view stops the test.
 */
export function useSpeedTest(networkKey: string | null) {
  const [state, setState] = useState<SpeedState>({ kind: "idle" });
  const [history, setHistory] = useState<SpeedResult[]>([]);
  const abort = useRef<AbortController | null>(null);

  // A finished test belongs to the network it ran on: on another network the pane shows that network's own.
  useEffect(() => {
    setState((s) => (s.kind === "done" && s.result.networkKey !== networkKey ? { kind: "idle" } : s));
  }, [networkKey]);

  useEffect(() => {
    void loadSpeedResults().then(setHistory);
    return () => {
      abort.current?.abort();
      void pauseMonitor("speed-test", false);
    };
  }, []);

  const run = useCallback(async () => {
    if (abort.current && !abort.current.signal.aborted) return; // one test at a time
    const controller = new AbortController();
    abort.current = controller;
    setState({ kind: "starting" });
    try {
      const r = await quickReadings();
      // Metered, or unknown (the Wi-Fi check failed): ask first, never assume unmetered.
      const prompt = meteredPrompt(metered(r));
      if (prompt) {
        const go = await confirmAlert({
          ...prompt,
          primaryAction: { title: "Run Anyway", style: Alert.ActionStyle.Destructive },
          dismissAction: { title: "Cancel" },
        });
        if (!go) {
          controller.abort();
          setState({ kind: "canceled", early: true });
          return;
        }
      }
      if (controller.signal.aborted) return;
      // The live pings wait, and the test starts only after the measurement cycle under way has ended.
      await pauseMonitor("speed-test", true);
      if (controller.signal.aborted) {
        void pauseMonitor("speed-test", false);
        return;
      }
      const result = await runSpeedTest(
        (progress) => !controller.signal.aborted && setState({ kind: "running", progress }),
        r,
        controller.signal,
      ).finally(() => void pauseMonitor("speed-test", false));
      if (controller.signal.aborted) return;
      setHistory(await loadSpeedResults());
      setState({ kind: "done", result });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      setState({ kind: "error", message });
      await showFailureToast(error, { title: "Speed test failed" });
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    const early = state.kind === "starting";
    abort.current?.abort();
    abort.current = null;
    void pauseMonitor("speed-test", false);
    setState({ kind: "canceled", early });
  }, [state.kind]);

  const busy = state.kind === "starting" || state.kind === "running";
  return { state, history, run, stop, busy };
}
