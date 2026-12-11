import { Advice, Agent, Problem, Reading, Snapshot, Window } from "../src/lib/snapshot";

// `npm test` runs with TZ=UTC and LC_ALL=en_GB, so times read 18:30 and weekdays Tue
export const NOW = Date.UTC(2026, 11, 5, 9, 0) / 1000; // Sat 5 Dec 2026, 09:00
export const HOUR = 3600;
export const DAY = 24 * HOUR;

export const win = (usedPercent: number | null, resetsAt: number | null = NOW + 3 * HOUR): Window => ({
  usedPercent,
  resetsAt,
});

/** An agent read 30 s ago: 10% of a 5-hour window resetting in 3 hours, 20% of a week resetting in 3 days. */
export function agent(name: string, reading: Partial<Reading> | null, problem: Problem | null = null): Agent {
  return {
    agent: name,
    route: null,
    problem,
    reading: reading && {
      observedAt: NOW - 30,
      fiveHour: win(10),
      sevenDay: win(20, NOW + 3 * DAY),
      plan: "pro",
      blocked: false,
      blockedBucket: null,
      models: [],
      resetCreditsAvailable: null,
      ...reading,
    },
  };
}

export const snapshot = (...agents: Agent[]): Snapshot => ({ schema: 1, app: "0.72.0", writtenAt: NOW - 30, agents });

export const withAdvice = (s: Snapshot, ...advice: Advice[]): Snapshot => ({ ...s, advice });

/** Lancetta's run-out advice: a `stop` for the 5-hour window, `week` for the week, unless told otherwise. */
export const runOut = (
  agentName: string,
  window: "fiveHour" | "sevenDay",
  at: number | null,
  kind = window === "fiveHour" ? "stop" : "week",
): Advice => ({
  kind,
  tone: "caution",
  agent: agentName,
  title: "At this pace…",
  steps: [],
  basis: "",
  window,
  at,
  first: true,
});
