import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { runSpeedTest, type SpeedTestRunner } from "../lib/engine/engine";
import { applyEvent, failRun, finishRun, initialRunState, isRunning, type RunState } from "../lib/run-state";

// Engine events arrive far faster than a Detail view can usefully redraw.
const RENDER_INTERVAL_MS = 100;

export interface SpeedTest extends RunState {
  frame: number;
  isRunning: boolean;
  restart: () => void;
}

export function useSpeedTest(runner: SpeedTestRunner = runSpeedTest): SpeedTest {
  const [{ state, frame }, setView] = useState({ state: initialRunState(), frame: 0 });
  const abortable = useRef<AbortController>(null);

  // usePromise owns starting, restarting, cancelling and reporting errors; live progress is streamed into the view here.
  const { revalidate } = usePromise(
    async (run: SpeedTestRunner) => {
      const signal = abortable.current?.signal;
      const startedAt = performance.now();
      let draft = initialRunState();
      let pendingRender: NodeJS.Timeout | undefined;

      const render = () => {
        clearTimeout(pendingRender);
        pendingRender = undefined;
        // A cancelled run must not draw over the one that replaced it.
        if (!signal?.aborted) {
          setView((current) => ({ state: draft, frame: current.frame + 1 }));
        }
      };

      render();
      try {
        const result = await run({
          signal,
          onEvent: (event, raw) => {
            draft = applyEvent(draft, event, raw);
            pendingRender ??= setTimeout(render, RENDER_INTERVAL_MS);
          },
        });
        draft = finishRun(draft, result, performance.now() - startedAt);
      } catch (error) {
        draft = failRun(draft, error);
        throw error;
      } finally {
        render();
      }
    },
    [runner],
    { abortable, failureToastOptions: { title: "Speed Test failed" } },
  );

  return { ...state, frame, isRunning: isRunning(state), restart: revalidate };
}
