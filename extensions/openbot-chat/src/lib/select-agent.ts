export type AgentMatch = {
  id: string;
  name: string;
};

export type AgentSelection<T extends AgentMatch> =
  { ok: true; agent: T; source: "argument" | "preference" | "first" } | { ok: false; reason: "none" | "not-found" };

function matchAgent<T extends AgentMatch>(agents: readonly T[], query: string): T | "none" | "ambiguous" {
  const exactId = agents.filter((agent) => agent.id === query);
  if (exactId.length === 1) return exactId[0];
  if (exactId.length > 1) return "ambiguous";

  const needle = query.toLowerCase();
  const matches = agents.filter((agent) => agent.id.toLowerCase() === needle || agent.name.toLowerCase() === needle);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return "ambiguous";
  return "none";
}

export function selectAgent<T extends AgentMatch>(
  agents: readonly T[],
  input: { argument?: string; preference?: string }
): AgentSelection<T> {
  if (agents.length === 0) return { ok: false, reason: "none" };

  const argument = input.argument?.trim() ?? "";
  const preference = input.preference?.trim() ?? "";

  if (argument) {
    const match = matchAgent(agents, argument);
    if (match === "none" || match === "ambiguous") return { ok: false, reason: "not-found" };
    return { ok: true, agent: match, source: "argument" };
  }

  if (preference) {
    const match = matchAgent(agents, preference);
    if (match === "none" || match === "ambiguous") return { ok: false, reason: "not-found" };
    return { ok: true, agent: match, source: "preference" };
  }

  return { ok: true, agent: agents[0], source: "first" };
}
