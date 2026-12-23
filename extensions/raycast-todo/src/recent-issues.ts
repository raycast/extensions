import { buildTrackerIssueUrl } from "./tracker";

export interface RecentIssue {
  key: string;
  summary: string;
}

export const RECENT_ISSUES_STORAGE_KEY = "recent-issues";
export const MAX_RECENT_ISSUES = 5;

export function parseRecentIssues(raw: unknown): RecentIssue[] {
  const parsed = typeof raw === "string" ? parseJson(raw) : raw;

  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed
    .map((item) => normalizeRecentIssue(item))
    .filter((item): item is RecentIssue => item !== undefined)
    .slice(0, MAX_RECENT_ISSUES);
}

export function serializeRecentIssues(issues: RecentIssue[]): string {
  return JSON.stringify(parseRecentIssues(issues));
}

export function prependRecentIssue(issues: RecentIssue[], issue: RecentIssue, max = MAX_RECENT_ISSUES): RecentIssue[] {
  const current = parseRecentIssues(issues);
  const nextIssue = normalizeRecentIssue(issue);

  if (!nextIssue) {
    return current.slice(0, max);
  }

  return [nextIssue, ...current.filter((item) => item.key !== nextIssue.key)].slice(0, max);
}

export function formatRecentIssueText(issue: RecentIssue, trackerWebUrl: string): string {
  const url = buildTrackerIssueUrl(trackerWebUrl, issue.key);

  return issue.summary ? `${issue.summary} — ${url}` : url;
}

function normalizeRecentIssue(value: unknown): RecentIssue | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const record = value as { key?: unknown; summary?: unknown };
  const key = toTrimmedString(record.key);

  if (!key) {
    return undefined;
  }

  return {
    key,
    summary: toTrimmedString(record.summary),
  };
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function toTrimmedString(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number") {
    return String(value);
  }

  return "";
}
