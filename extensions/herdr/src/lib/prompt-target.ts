import type { HerdrTarget } from "./types";

export interface PromptLaunchContext {
  paneId?: string;
  targetKey?: string;
}

export type TargetedAgentRef = {
  pane_id: string;
  rawId?: string;
  target?: HerdrTarget;
};

/**
 * Resolve a prompt launch context to one agent without crossing machines.
 * Raw pane IDs are only unique within a target, so an explicit target must
 * match too. A target-only context selects the first agent on that target; it
 * never falls back to another machine's agent.
 */
export function resolvePromptAgent<T extends TargetedAgentRef>(
  agents: T[],
  context?: PromptLaunchContext,
): T | undefined {
  const launchTarget = context?.targetKey;
  const launchPane = context?.paneId;
  const inTarget = (agent: T) => !launchTarget || agent.target?.key === launchTarget;

  if (launchPane) {
    return agents.find((agent) => (agent.pane_id === launchPane || agent.rawId === launchPane) && inTarget(agent));
  }
  if (launchTarget) return agents.find(inTarget);
  return agents[0];
}
