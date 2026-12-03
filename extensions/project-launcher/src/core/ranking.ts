import type { Project } from "./project";
import type { UsageRecord, UsageStore } from "./usage";

const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 604_800_000;
const MONTH = 2_592_000_000;
const YEAR = 31_536_000_000;

const SEPARATORS = "/\\_-. @:";

/**
 * Weight of a single opening, decaying with age. This is the frecency idea used
 * by Quick Open Project: a project opened five times yesterday outranks a
 * project opened once last month.
 */
function visitWeight(age: number): number {
  if (age < HOUR) return 100;
  if (age < DAY) return 70;
  if (age < WEEK) return 50;
  if (age < MONTH) return 30;
  if (age < YEAR) return 10;
  return 5;
}

export function frecencyScore(record: UsageRecord | undefined, now: number): number {
  if (!record) {
    return 0;
  }

  const score = record.visits.reduce((total, visit) => total + visitWeight(Math.max(0, now - visit)), 0);

  // Projects opened many times but never recently still deserve a nudge.
  return score + Math.min(record.count, 20) * 2;
}

/**
 * Recency reported by an editor source. Sources only expose ordering, not
 * timestamps, so the best rank is converted into a smooth bonus.
 */
export function recencyBoost(rank: number | undefined): number {
  return rank === undefined ? 0 : 120 / (1 + rank / 3);
}

function activityScore(project: Project, usage: UsageStore, now: number): number {
  return frecencyScore(usage.records[project.id], now) + recencyBoost(project.rank);
}

/** Copies usage information onto the projects and marks the pinned ones. */
export function applyUsage(projects: Project[], usage: UsageStore): Project[] {
  return projects.map((project) => {
    const record = usage.records[project.id];
    if (!record) {
      return project;
    }

    const lastVisit = record.visits[record.visits.length - 1];

    return {
      ...project,
      frequency: record.count,
      pinnedAt: record.pinnedAt,
      lastOpenedAt:
        lastVisit !== undefined && (project.lastOpenedAt === undefined || lastVisit > project.lastOpenedAt)
          ? lastVisit
          : project.lastOpenedAt,
    };
  });
}

/**
 * Orders projects: pinned first, then by the requested query, then by activity.
 * Projects that do not match the query are dropped.
 */
export function rankProjects(projects: Project[], query: string, usage: UsageStore, now = Date.now()): Project[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const scored = projects.map((project) => ({
    project,
    relevance: tokens.length === 0 ? 0 : relevanceScore(project, tokens),
    activity: activityScore(project, usage, now),
  }));

  const matching = tokens.length === 0 ? scored : scored.filter((entry) => entry.relevance > 0);

  return matching
    .sort((a, b) => {
      const pinnedA = a.project.pinnedAt !== undefined;
      const pinnedB = b.project.pinnedAt !== undefined;
      if (pinnedA !== pinnedB) {
        return pinnedA ? -1 : 1;
      }

      if (pinnedA && pinnedB) {
        return (a.project.pinnedAt ?? 0) - (b.project.pinnedAt ?? 0) || a.project.name.localeCompare(b.project.name);
      }

      const scoreA = a.relevance + a.activity * 0.35;
      const scoreB = b.relevance + b.activity * 0.35;

      return scoreB - scoreA || a.project.name.localeCompare(b.project.name);
    })
    .map((entry) => entry.project);
}

function relevanceScore(project: Project, tokens: string[]): number {
  let total = 0;

  for (const token of tokens) {
    const nameScore = fuzzyScore(project.name, token);
    const pathScore = fuzzyScore(project.displayPath, token) * 0.6;
    const best = Math.max(nameScore * 1.6, pathScore);

    if (best <= 0) {
      return 0;
    }

    total += best;
  }

  return total;
}

/**
 * Scores how well `query` matches `text`. Returns 0 when there is no match, a
 * higher number for better matches: substring hits beat subsequence hits,
 * matches at a word/path boundary beat matches in the middle.
 */
export function fuzzyScore(text: string, query: string): number {
  if (!query) {
    return 1;
  }

  const haystack = text.toLowerCase();
  if (query.length > haystack.length) {
    return 0;
  }

  const direct = haystack.indexOf(query);
  if (direct !== -1) {
    let score = 1000 - direct * 2;
    if (direct === 0) {
      score += 300;
    } else if (isBoundary(haystack, direct)) {
      score += 150;
    }

    return score + Math.min(query.length, 40) * 2;
  }

  let score = 0;
  let cursor = 0;
  let firstMatch = -1;
  let consecutive = 0;

  for (let i = 0; i < query.length; i++) {
    const found = haystack.indexOf(query[i], cursor);
    if (found === -1) {
      return 0;
    }

    if (firstMatch === -1) {
      firstMatch = found;
    }

    if (found === cursor && i > 0) {
      consecutive += 1;
      score += consecutive * 8;
    } else {
      consecutive = 0;
      score += 4;
    }

    if (isBoundary(haystack, found)) {
      score += 20;
    }

    cursor = found + 1;
  }

  score += 300 - Math.min(firstMatch, 100) * 2;
  score -= Math.min(haystack.length, 200) * 0.2;

  return Math.max(score, 1);
}

function isBoundary(text: string, index: number): boolean {
  return index === 0 || SEPARATORS.includes(text[index - 1]);
}
