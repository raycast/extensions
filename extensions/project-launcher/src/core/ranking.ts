import type { Project } from "./project";
import type { UsageRecord, UsageStore } from "./usage";

const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 604_800_000;
const MONTH = 2_592_000_000;
const YEAR = 31_536_000_000;

const SEPARATORS = "/\\_-. @:";

/**
 * Weight of a single opening, halved at every step further into the past: an
 * opening from last month is worth an eighth of one from the last hour. Frecency
 * only ranks projects against each other, so the shape of the curve is what
 * matters — a flat one lets a year of history bury whatever is used right now.
 *
 * The two oldest tiers drop faster than 0.5 per step on purpose: plain halving
 * leaves month and year only 2x apart, which flattens the difference between
 * "used this month" and "used last year" that the tiers are there to express.
 */
function visitWeight(age: number): number {
  if (age < HOUR) return 100;
  if (age < DAY) return 50;
  if (age < WEEK) return 25;
  if (age < MONTH) return 12;
  if (age < YEAR) return 3;
  return 1;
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

/**
 * How long the most recent opening keeps the first slot. Frecency cannot express
 * this case: one opening is worth 100, while a project opened for months carries
 * thousands, so the project the user just opened and accidentally closed sinks
 * below its own history. The editor's recency rank does not help either, since
 * an opening done from here does not reach its storage right away.
 *
 * A week is generous enough for "the project from the last session" and still
 * lets the slot fall back to frecency once the launcher has not been used for a
 * while, instead of parking a month-old entry on top forever.
 */
const JUST_OPENED_WINDOW = 7 * 24 * 60 * 60_000;

function lastOpenedAt(project: Project, usage: UsageStore): number {
  const visits = usage.records[project.id]?.visits;
  const lastVisit = visits?.[visits.length - 1];

  return Math.max(project.lastOpenedAt ?? 0, lastVisit ?? 0);
}

/**
 * The timestamp the first slot belongs to: the latest opening still inside the
 * window. Only that one qualifies, so the slot moves on as soon as another
 * project is opened — it never accumulates a block of "recently touched" rows.
 * Missing projects are skipped: a deleted folder must not hold the top row.
 */
function latestOpening(projects: Project[], usage: UsageStore, now: number): number {
  let latest = 0;

  for (const project of projects) {
    if (project.missing) {
      continue;
    }

    const lastOpened = lastOpenedAt(project, usage);
    if (lastOpened > latest && now - lastOpened <= JUST_OPENED_WINDOW) {
      latest = lastOpened;
    }
  }

  return latest;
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
 * Orders projects: pinned first, then the one opened last while browsing, then
 * by the requested query, then by activity. Projects that do not match the query
 * are dropped.
 */
export function rankProjects(projects: Project[], query: string, usage: UsageStore, now = Date.now()): Project[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  // Browsing only: a query states an intent of its own, and match quality wins.
  const latest = tokens.length === 0 ? latestOpening(projects, usage, now) : 0;

  const scored = projects.map((project) => ({
    project,
    relevance: tokens.length === 0 ? 0 : relevanceScore(project, tokens),
    activity: activityScore(project, usage, now),
    justOpened: latest > 0 && !project.missing && lastOpenedAt(project, usage) === latest ? latest : 0,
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

      // Browsing: the last project opened takes the first slot, right below the
      // pinned block. A query is left alone — there the user is stating an intent
      // and match quality has to win.
      if (a.justOpened !== b.justOpened) {
        return b.justOpened - a.justOpened;
      }

      if (a.justOpened > 0) {
        return a.project.name.localeCompare(b.project.name);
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
