export const RUNNER_HEARTBEAT_STALE_MS = 30_000;
export const RUNNER_STALE_GRACE_SEC = 15;

export type WindowsLivenessInput = {
  heartbeatAgeMs: number;
  /**
   * Result of checking the recorded pid against the process start time captured
   * when the runner was spawned. Undefined when that check could not be made.
   * Only consulted after the heartbeat is stale.
   */
  sameProcessAlive?: boolean;
  suspectUptimeSec?: number;
  nowUptimeSec: number;
};

export type WindowsLivenessDecision = {
  alive: boolean;
  suspectUptimeSec?: number;
};

// A stale heartbeat on its own is not proof the runner exited: sleep freezes the
// heartbeat while the process is still there. Trust a fresh heartbeat, then the
// process identity. The uptime grace is only for when identity cannot be read,
// and it starts at the first observation so earlier sleep does not count.
export function evaluateWindowsRunnerLiveness(input: WindowsLivenessInput): WindowsLivenessDecision {
  if (input.heartbeatAgeMs < RUNNER_HEARTBEAT_STALE_MS) return { alive: true };
  if (input.sameProcessAlive === true) return { alive: true };
  if (input.sameProcessAlive === false) return { alive: false };

  const since = input.suspectUptimeSec;
  if (since === undefined) return { alive: true, suspectUptimeSec: input.nowUptimeSec };
  if (input.nowUptimeSec - since < RUNNER_STALE_GRACE_SEC) {
    return { alive: true, suspectUptimeSec: since };
  }
  return { alive: false, suspectUptimeSec: since };
}
