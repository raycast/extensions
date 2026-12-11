import type { CodexThread, CodexThreadSource } from "./app-server";

export type CodexThreadDescendants = {
  direct: CodexThread[];
  nested: CodexThread[];
};

export type CodexChildThreadKind = "subagent" | "automation" | "maintenance";

// Codex starts review, compaction, memory, and guardian threads itself to keep
// a thread going. Automations are scheduled jobs the user set up, so they are
// neither housekeeping nor an agent launched from this thread.
export function getChildThreadKind(
  source: CodexThreadSource,
): CodexChildThreadKind {
  if (typeof source === "string" || !("subAgent" in source)) {
    return "maintenance";
  }
  const { subAgent } = source;
  if (typeof subAgent === "string") return "maintenance";

  const systemKind = getSystemSubagentKind(source);
  if (systemKind === "automation") return "automation";
  return systemKind ? "maintenance" : "subagent";
}

export function getSystemSubagentKind(
  source: CodexThreadSource,
): "guardian" | "automation" | null {
  if (typeof source === "string" || !("subAgent" in source)) return null;
  const { subAgent } = source;
  if (typeof subAgent === "string" || !("other" in subAgent)) return null;
  const { other } = subAgent;
  if (other === "guardian") return "guardian";
  if (other.startsWith("agent_job:")) return "automation";
  return null;
}

export function isVisibleInThreadSearch(
  { source, parentThreadId }: Pick<CodexThread, "source" | "parentThreadId">,
  visibility: { showChildThreads: boolean; showGuardianReviews: boolean },
): boolean {
  if (getSystemSubagentKind(source) === "guardian") {
    return visibility.showGuardianReviews;
  }
  return parentThreadId === null || visibility.showChildThreads;
}

// Older rollouts persisted spawned subagents without a top-level parent, so
// the spawn record inside the source is the only place the parent survives.
export function getSpawnParentThreadId(
  source: CodexThreadSource,
): string | null {
  if (typeof source === "string" || !("subAgent" in source)) return null;
  const subAgent = source.subAgent;
  if (typeof subAgent === "string" || !("thread_spawn" in subAgent))
    return null;
  return subAgent.thread_spawn.parent_thread_id;
}

export function partitionThreadDescendants(
  threadId: string,
  threads: readonly CodexThread[],
): CodexThreadDescendants {
  const threadsById = new Map<string, CodexThread>();
  for (const thread of threads) {
    const existingThread = threadsById.get(thread.id);
    if (!existingThread || thread.updatedAt > existingThread.updatedAt) {
      threadsById.set(thread.id, thread);
    }
  }

  const direct: CodexThread[] = [];
  const nested: CodexThread[] = [];
  for (const thread of threadsById.values()) {
    if (thread.parentThreadId === threadId) {
      direct.push(thread);
    } else {
      nested.push(thread);
    }
  }

  direct.sort(byNewestFirst);
  nested.sort(byNewestFirst);
  return { direct, nested };
}

function byNewestFirst(left: CodexThread, right: CodexThread): number {
  return right.updatedAt - left.updatedAt;
}
