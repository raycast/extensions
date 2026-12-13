import { basename } from "node:path";

export type AgentSessionCount = {
  agent: string;
  count: number;
};

export type SearchIndexStatus = {
  enabled: boolean;
  phase: string;
  filesIndexed: number;
  filesDue: number;
  messagesIndexed: number;
  sessionsByAgent: AgentSessionCount[];
};

export type SearchHit = {
  agent: string;
  sessionId: string;
  title: string;
  cwd: string | null;
  branch: string | null;
  updatedAt: number | null;
  messageCount: number | null;
  snippet: string | null;
  evidenceRole: string | null;
  evidenceTimestamp: number | null;
  filePath: string | null;
  resumeCommand: string | null;
};

export type SearchResponse =
  | { kind: "unavailable"; reason: string }
  | {
      kind: "results";
      hits: SearchHit[];
      hasMore: boolean;
      durationMs: number | null;
    };

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

const asString = (value: unknown): string =>
  typeof value === "string" ? value : "";

const asNullableString = (value: unknown): string | null => {
  const trimmed = asString(value).trim();
  return trimmed ? trimmed : null;
};

const asNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** Orca dates a hit with an ISO string; a number is taken as milliseconds already. */
function parseTimestamp(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/** Orca marks what matched as `[[term]]`; the preview shows it in bold. */
export function formatSnippetMarkdown(snippet: string): string {
  return snippet.replace(/\[\[([^\]]+)\]\]/g, "**$1**");
}

/** The result of `orca search --index-status`. */
export function parseSearchIndexStatus(result: unknown): SearchIndexStatus {
  const record = asRecord(result);
  const sessionsByAgent: AgentSessionCount[] = [];

  for (const [agent, rawCount] of Object.entries(
    asRecord(record.sessionsByAgent),
  )) {
    const count = asNumber(rawCount);
    if (agent && count !== null && count > 0) {
      sessionsByAgent.push({ agent, count });
    }
  }
  // The agent with the most sessions first; a tie goes by name.
  sessionsByAgent.sort(
    (a, b) => b.count - a.count || a.agent.localeCompare(b.agent),
  );

  return {
    enabled: record.enabled === true,
    phase: asNullableString(record.phase) ?? "idle",
    filesIndexed: asNumber(record.filesIndexed) ?? 0,
    filesDue: asNumber(record.filesDue) ?? 0,
    messagesIndexed: asNumber(record.messagesIndexed) ?? 0,
    sessionsByAgent,
  };
}

function parseHit(rawInput: unknown): SearchHit | null {
  const raw = asRecord(rawInput);
  const sessionId = asNullableString(raw.sessionId);
  if (!sessionId) return null;

  const cwd = asNullableString(raw.cwd);
  const title =
    asNullableString(raw.title) ??
    (cwd ? basename(cwd) : null) ??
    "Untitled Session";
  const evidence = asRecord(raw.evidence);
  const source = asRecord(raw.source);

  return {
    agent: asNullableString(raw.agent) ?? "unknown",
    sessionId,
    title,
    cwd,
    branch: asNullableString(raw.branch),
    updatedAt: parseTimestamp(raw.updatedAt),
    messageCount: asNumber(raw.messageCount),
    snippet: asNullableString(evidence.snippet),
    evidenceRole: asNullableString(evidence.role),
    evidenceTimestamp: parseTimestamp(evidence.timestamp),
    filePath: asNullableString(source.filePath),
    resumeCommand: asNullableString(raw.resumeCommand),
  };
}

/** The result of `orca search`: hits, or the reason the index cannot be searched. */
export function parseSearchResponse(result: unknown): SearchResponse {
  const record = asRecord(result);
  if (record.kind === "unavailable") {
    return {
      kind: "unavailable",
      reason: asNullableString(record.reason) ?? "unavailable",
    };
  }

  const hits: SearchHit[] = [];
  for (const rawHit of Array.isArray(record.hits) ? record.hits : []) {
    const parsed = parseHit(rawHit);
    if (parsed) hits.push(parsed);
  }

  return {
    kind: "results",
    hits,
    hasMore: asRecord(record.page).hasMore === true,
    durationMs: asNumber(record.durationMs),
  };
}
