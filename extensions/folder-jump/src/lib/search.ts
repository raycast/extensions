import { isCjk, normalizeQuery, scoreToken, tokenize } from "./fuzzy";
import { FolderEntry, MatchReason, ResultLabel, SearchContext, SearchResult } from "./types";

const DAY = 24 * 60 * 60 * 1000;

/** zoxide-style frecency: more opens and more recent opens score higher. */
export function frecency(count: number, last: number, now: number): number {
  const age = now - last;
  const factor = age < DAY / 6 ? 4 : age < DAY ? 2 : age < 7 * DAY ? 1 : 0.5;
  return count * factor;
}

function usageBoost(entry: FolderEntry, ctx: SearchContext): number {
  let boost = 0;
  const h = ctx.usage.history[entry.path];
  if (h) boost += 90 * Math.log1p(frecency(h[0], h[1], ctx.now));
  const z = ctx.meta.zoxide[entry.path.toLowerCase()];
  if (z) boost += 35 * Math.log1p(z);
  return boost;
}

function structureAdjust(entry: FolderEntry, queryWantsHidden: boolean): number {
  let adj = 0;
  if (entry.isProject) adj += 150;
  adj -= 10 * Math.max(0, entry.depth - 2);
  // Folders inside hidden tool folders (~/.vscode/…, ~/.npm/…) are rarely what you want; a hidden folder itself (~/.ssh) is fine.
  if (entry.hidden && !queryWantsHidden) {
    const parent = entry.displayLower.slice(0, entry.displayLower.length - entry.nameLower.length);
    if (parent.includes("/.")) adj -= 30;
  }
  adj -= Math.min(entry.display.length, 120) * 0.3;
  return adj;
}

/** Folders to show when the query is empty: what you open most, then what zoxide knows. */
export function recentFolders(entries: FolderEntry[], ctx: SearchContext, limit = 50): SearchResult[] {
  const scored: SearchResult[] = [];
  for (const entry of entries) {
    const boost = usageBoost(entry, ctx);
    if (boost > 0) scored.push({ entry, score: boost, reasons: ["recent"], labels: [] });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

/**
 * Rank folders for a query.
 * Every token must match the folder name, its path, a keyword, or its project description.
 */
export function searchFolders(entries: FolderEntry[], query: string, ctx: SearchContext, limit = 80): SearchResult[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return recentFolders(entries, ctx, limit);
  const whole = normalizeQuery(query);
  const queryWantsHidden = tokens.some((t) => t.startsWith("."));

  // Tier 1: exact keyword (the whole query, or a single token).
  const keywordPaths = new Map<string, { bonus: number; keyword: string }>();
  for (const [i, key] of [whole, ...tokens].entries()) {
    const bonus = i === 0 ? 3000 : 900;
    for (const p of ctx.keywords.get(key) ?? []) {
      if ((keywordPaths.get(p)?.bonus ?? 0) < bonus) keywordPaths.set(p, { bonus, keyword: key });
    }
  }
  // Tier 3: learned picks for this exact query, or for a longer query that starts with it.
  const learnedPaths = new Map<string, { bonus: number; query: string }>();
  for (const [learnedQuery, picks] of Object.entries(ctx.usage.learned)) {
    const exact = learnedQuery === whole;
    if (!exact && !(whole.length >= 2 && learnedQuery.startsWith(whole))) continue;
    for (const [p, count] of Object.entries(picks)) {
      const bonus = (exact ? 400 : 150) * Math.log1p(count);
      if ((learnedPaths.get(p)?.bonus ?? 0) < bonus) learnedPaths.set(p, { bonus, query: learnedQuery });
    }
  }

  const results: SearchResult[] = [];
  for (const entry of entries) {
    const reasons: MatchReason[] = [];
    const labels: ResultLabel[] = [];
    let score = 0;
    const projectSources = entry.isProject ? ctx.meta.projects[entry.path] : undefined;

    let allMatched = true;
    for (const token of tokens) {
      let best = -1;
      let reason: MatchReason = "name";
      if (token.includes("/")) {
        const s = scoreToken(token, entry.displayLower, entry.display);
        if (s >= 0) {
          best = s * 0.8;
          reason = "path";
        }
      } else {
        const original = entry.display.slice(entry.display.length - entry.nameLower.length);
        let sName = scoreToken(token, entry.nameLower, original);
        // ".ssh" should match "ssh" as well as an exact name does.
        if (entry.nameLower.startsWith(".") && !token.startsWith(".")) {
          sName = Math.max(sName, scoreToken(token, entry.nameLower.slice(1), original.slice(1)));
        }
        if (sName >= 0) best = sName;
        // Parent path segments count, but less than the folder's own name.
        if (best < 600) {
          const parentLower = entry.displayLower.slice(0, entry.displayLower.length - entry.nameLower.length);
          if (parentLower.includes(token)) {
            // A whole parent segment ("claude" for ~/.claude/skills) counts more than a partial hit.
            const whole = parentLower.split("/").some((seg) => seg === token || seg === "." + token);
            const s = whole ? 500 : 300;
            if (s > best) {
              best = s;
              reason = "path";
            }
          }
        }
        // Tier 2: project description (README, manifest, git remote). Substring match also covers CJK text.
        if (projectSources && (token.length >= 3 || isCjk(token)) && 380 > best) {
          const source = Object.keys(projectSources).find((src) => projectSources[src].includes(token));
          if (source) {
            best = 380;
            reason = "project";
            labels.push({ reason: "project", text: `${source}: ${token}` });
          }
        }
      }
      if (best < 0) {
        allMatched = false;
        break;
      }
      score += best;
      if (!reasons.includes(reason)) reasons.push(reason);
    }

    const kw = keywordPaths.get(entry.path);
    const learned = learnedPaths.get(entry.path);
    if (!allMatched && !kw && !learned) continue;
    if (kw) {
      score += kw.bonus;
      reasons.unshift("keyword");
      labels.unshift({ reason: "keyword", text: `keyword: ${kw.keyword}` });
    }
    if (learned) {
      score += learned.bonus;
      reasons.push("learned");
      labels.push({ reason: "learned", text: `learned from "${learned.query}"` });
    }
    // A project label only explains the result when the name alone would not.
    const finalLabels = reasons.includes("project") || kw || learned ? labels : [];
    score += usageBoost(entry, ctx) + structureAdjust(entry, queryWantsHidden);
    results.push({ entry, score, reasons, labels: finalLabels });
  }

  results.sort((a, b) => b.score - a.score || a.entry.display.length - b.entry.display.length);
  return results.slice(0, limit);
}
