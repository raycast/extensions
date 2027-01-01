import type { LiveFinished, LiveResponse, LiveSession, LiveState } from "../src/lib/claudescope";

export function sessionMeta(id: string) {
  return {
    id,
    projectId: "p1",
    projectDisplayName: "Project",
    title: "Title",
    startedAt: "2027-01-01T10:00:00.000Z",
    endedAt: "2027-01-01T11:00:00.000Z",
    messageCount: 3,
    totalTokens: 10,
    totalCostUsd: 0.1,
    connectorId: "claude-code",
  };
}

export function searchHit(sessionId: string) {
  return { sessionId, projectId: "p1", title: "Title", snippet: "…", score: 1, messageUuid: "m1", role: "user" };
}

export function liveSession(id: string, state: LiveState): LiveSession {
  return {
    meta: { ...sessionMeta(id), models: [] },
    state,
    lastWriteMs: 0,
    subagents: { running: 0, done: 0 },
    usageGranularity: "message",
    runs: [],
  };
}

export function finishedSession(id: string): LiveFinished {
  return { meta: { ...sessionMeta(id), models: [] }, lastWriteMs: 0, usageGranularity: "message" };
}

export function liveResponse(extra: Partial<LiveResponse> = {}): LiveResponse {
  return { windowMinutes: 15, sessions: [], truncated: 0, finished: [], ...extra };
}
