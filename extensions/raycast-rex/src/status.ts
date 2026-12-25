type State = "working" | "done" | "idle" | "error" | "unknown" | "unavailable" | "reply" | "approval";
export type Status = { state: State; reportedAt?: string };

export function isWaiting({ state }: Status) {
  return state === "reply" || state === "approval";
}

export function waitingFirst(a: Status, b: Status) {
  return Number(isWaiting(b)) - Number(isWaiting(a));
}

export function statusLabel({ state }: Status) {
  if (state === "reply") return "Awaiting reply";
  if (state === "approval") return "Awaiting approval";
  if (state === "unavailable") return "Status unavailable";
  return compactStatusLabel({ state });
}

export function compactStatusLabel({ state }: Status) {
  return state.charAt(0).toUpperCase() + state.slice(1);
}

const applications = new Map([
  ["codex", "Codex"],
  ["claude-code", "Claude Code"],
  ["claude", "Claude Code"],
  ["pi", "Pi"],
]);

export function status(records: Record<string, unknown>[], pid: number, name: string): Status {
  const matching = records.filter(
    ({ owner }) => owner && typeof owner === "object" && "pid" in owner && owner.pid === pid,
  );
  if (matching.length !== 1) return { state: "unknown" };
  const { state, kind, updated_at, app, effective_app } = matching[0];
  for (const source of [app, effective_app]) {
    if (source != null && (typeof source !== "string" || applications.get(source) !== name))
      return { state: "unknown" };
  }
  const time: Pick<Status, "reportedAt"> = {};
  if (updated_at != null) {
    if (typeof updated_at !== "string" || !Number.isFinite(Date.parse(updated_at))) return { state: "unknown" };
    time.reportedAt = updated_at;
  }
  if (state === "blocked") {
    if (kind === "question") return { state: "reply", ...time };
    if (kind === "permission") return { state: "approval", ...time };
  }
  if (state === "working" || state === "idle" || state === "error" || state === "done") return { state, ...time };
  return { state: "unknown", ...time };
}
