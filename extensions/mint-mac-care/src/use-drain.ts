import { useCallback, useEffect, useRef, useState } from "react";
import type { Agent } from "./agents-model";
import { nextDots, settledDots } from "./agents-pane";
import type { Motion, RunWay } from "./agents-pane";
import { settledRows } from "./use-progress";

/** One beat: a column of dots at the most goes in it. */
export const BEAT_MS = 120;

/** The run on the page: its tool as it was when the run began (the figures move with the dots, not with a new read). */
export type Draining = { tool: string; agent: Agent; motion: Motion };
type Begin = {
  agent: Agent;
  way: RunWay;
  /** What the pane said the run takes, and the dots that stand for it. */
  offered: number;
  dots: number;
  /** The run's progress file, and the bytes of each row Mint names there; none for one Mint does not count. */
  token?: string;
  weights?: ReadonlyMap<string, number>;
};

/**
 * The field during a run (Yukun, 2026-12-23: "就是一按它就可以把它清掉 … 柱状条移动，然后显示空间拿回来了"): the dots of
 * what Mint has finished go, a column every 120 ms at the most, and stand still while Mint is still at the next file.
 * `end` plays the rest once Mint has answered, so a run over in a blink is still seen.
 */
export function useDrain() {
  const [draining, setDraining] = useState<Draining | undefined>();
  const now = useRef<(Draining & { target: number; ended?: () => void }) | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = undefined;
  };
  useEffect(() => stop, []);

  const begin = useCallback(({ agent, way, offered, dots, token, weights }: Begin) => {
    stop();
    const motion: Motion = { way, offered, bytes: offered, dots: 0, of: dots, lead: dots > 0 };
    now.current = { tool: agent.tool, agent, motion, target: 0 };
    setDraining({ tool: agent.tool, agent, motion });
    timer.current = setInterval(() => {
      const run = now.current;
      if (!run) return;
      if (!run.ended && token && weights)
        run.target = Math.max(run.target, settledDots(weights, settledRows(token), run.motion.of));
      if (run.motion.dots < run.target) {
        const next = nextDots(run.motion.dots, run.target, run.motion.of);
        run.motion = { ...run.motion, dots: next, lead: next < run.motion.of };
        setDraining({ tool: run.tool, agent: run.agent, motion: run.motion });
      } else if (run.ended) {
        stop();
        run.ended();
      }
    }, BEAT_MS);
  }, []);

  /** Mint has answered: `bytes` is what came back, `share` how much of the run it finished. */
  const end = useCallback((bytes: number, share: number): Promise<void> => {
    const run = now.current;
    if (!run || !timer.current) return Promise.resolve();
    const finished = Math.max(0, Math.min(1, share));
    // What the run would have given back whole, so its last frame says what it did.
    run.motion = { ...run.motion, bytes: finished > 0 ? bytes / finished : 0 };
    run.target = Math.max(run.motion.dots, Math.round(finished * run.motion.of));
    return new Promise((resolve) => {
      run.ended = resolve;
    });
  }, []);

  const clear = useCallback(() => {
    stop();
    now.current = undefined;
    setDraining(undefined);
  }, []);

  return { draining, begin, end, clear };
}
