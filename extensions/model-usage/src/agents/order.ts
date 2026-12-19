import type { AgentId } from "./types.ts";

/** LocalStorage key of the user's saved provider order. */
export const AGENT_ORDER_KEY = "agent-order";

export const DEFAULT_AGENT_ORDER = [
  "claude",
  "codex",
  "antigravity",
  "cursor",
  "devin",
  "opencode-go",
  "muse",
  "openrouter",
  "ollama",
  "copilot",
] as const satisfies ReadonlyArray<AgentId>;

/** Rows from unknown providers, or providers missing from the order, sort to the end. */
const UNRANKED = Number.MAX_SAFE_INTEGER;

/** Longest id first, so a row id like `opencode-go-1` resolves to `opencode-go` rather than a shorter prefix. */
const PROVIDERS_LONGEST_FIRST: readonly AgentId[] = [...DEFAULT_AGENT_ORDER].sort((a, b) => b.length - a.length);

export function isDefaultAgentId(candidate: string): candidate is AgentId {
  return (DEFAULT_AGENT_ORDER as readonly string[]).includes(candidate);
}

/** The provider behind a list or menu-bar row id: `codex` and `codex-account-1` both give `codex`. */
export function resolveProviderId(id: string): AgentId | undefined {
  if (isDefaultAgentId(id)) return id;
  return PROVIDERS_LONGEST_FIRST.find((provider) => id.startsWith(`${provider}-`));
}

/** Partition an already ordered list without changing provider or account order within either group. */
export function activeFirst<T>(rows: readonly T[], isActive: (row: T) => boolean): T[] {
  const flags = rows.map((row) => isActive(row));
  const pick = (wanted: boolean): T[] => rows.filter((_, index) => flags[index] === wanted);
  return [...pick(true), ...pick(false)];
}

interface ListedAgent {
  agentId: AgentId;
  active: boolean;
}

/** `order` with two providers' places exchanged, or undefined when either isn't in it. */
function exchange(order: readonly AgentId[], first: AgentId, second: AgentId): AgentId[] | undefined {
  const firstAt = order.indexOf(first);
  const secondAt = order.indexOf(second);
  if (firstAt === -1 || secondAt === -1) return undefined;
  const next = order.slice();
  next[firstAt] = second;
  next[secondAt] = first;
  return next;
}

/** Move one provider past its visible neighbour. Hidden providers keep their saved positions. */
export function agentMoves(
  providerOrder: readonly AgentId[],
  listed: readonly ListedAgent[],
  index: number,
): { up: AgentId[] | undefined; down: AgentId[] | undefined } {
  const moving = listed[index];
  const sameGroup = listed.filter((row) => row.active === moving.active).map((row) => row.agentId);
  const neighbours = Array.from(new Set(sameGroup));
  const at = neighbours.indexOf(moving.agentId);
  const swapWith = (other: AgentId | undefined): AgentId[] | undefined =>
    other === undefined ? undefined : exchange(providerOrder, moving.agentId, other);
  return { up: swapWith(neighbours[at - 1]), down: swapWith(neighbours[at + 1]) };
}

function rankByProvider(order: readonly AgentId[]): (rowId: string) => number {
  const rankOf = new Map(order.map((provider, rank) => [provider, rank]));
  return (rowId) => {
    const provider = resolveProviderId(rowId);
    return provider === undefined ? UNRANKED : (rankOf.get(provider) ?? UNRANKED);
  };
}

/** Rows in provider order; rows of the same provider keep the order they came in. */
export function sortByAgentOrder<T extends { id: string }>(rows: readonly T[], providerOrder: readonly AgentId[]): T[] {
  const rank = rankByProvider(providerOrder);
  return rows
    .map((row) => ({ row, rank: rank(row.id) }))
    .sort((a, b) => a.rank - b.rank) // Array#sort is stable, so ties keep their input order.
    .map((ranked) => ranked.row);
}

function storedArray(stored: string | readonly unknown[] | undefined): readonly unknown[] | undefined {
  if (typeof stored !== "string") return Array.isArray(stored) ? stored : undefined;
  try {
    const value: unknown = JSON.parse(stored);
    return Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The saved order, with providers it doesn't mention appended; null when nothing usable is saved. */
export function parseStoredAgentOrder(
  saved: string | readonly unknown[] | undefined,
  isKnownId: (id: string) => id is AgentId,
  everyId: readonly AgentId[],
): AgentId[] | null {
  const listed = (storedArray(saved) ?? []).filter(
    (entry): entry is AgentId => typeof entry === "string" && isKnownId(entry),
  );
  if (listed.length === 0) return null;
  return listed.concat(everyId.filter((provider) => !listed.includes(provider)));
}

/** The first row of the highest-placed provider in the saved order, else the first row. */
export function getInitialSelectedRowId(
  rows: readonly { agentId: AgentId; rowId: string }[],
  preferredOrder?: readonly AgentId[],
): string | undefined {
  const rowFor = (provider: AgentId): { rowId: string } | undefined => rows.find((row) => row.agentId === provider);
  const preferred = (preferredOrder ?? []).map(rowFor).find((row) => row !== undefined);
  return (preferred ?? rows[0])?.rowId;
}

/** A row id handed over at launch, if it is one. */
export function getRequestedSelectedRowId(launchValue: unknown): string | undefined {
  return typeof launchValue === "string" ? launchValue : undefined;
}
