import type { Agent } from "./types";

export function routineSubtitle(agent: Agent): string {
  const active = agent.routines.filter((routine) => routine.active).length;
  if (agent.routines.length === 0) return "No routines";
  if (active === 0) return "No active routines";
  if (active === 1) return "1 active routine";
  return `${active} active routines`;
}
