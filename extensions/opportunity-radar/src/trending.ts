import { createHash } from "node:crypto";
import { DomUtils, parseDocument } from "htmlparser2";
import type { Story } from "./stories";

export const dailyUrl = "https://github.com/trending?since=daily";

// A rank is a position on one page. Reject the whole snapshot if a row is
// unreadable, since skipping it would silently promote everything below it.
export function parseTrending(html: string, checked: number): Story[] {
  const { getElementsByTagName, findOne, textContent } = DomUtils;
  const rows = getElementsByTagName("article", parseDocument(html).children);
  if (!rows.length || !/<\/html>\s*$/i.test(html))
    throw Error("Incomplete GitHub Trending page");
  const seen = new Set<string>();
  return rows.map(({ children }, index) => {
    const heading = getElementsByTagName("h2", children)[0];
    const path = heading && getElementsByTagName("a", heading)[0]?.attribs.href;
    if (!path || !/^\/[\w-]+\/[\w.-]+$/.test(path) || /\/\.{1,2}$/.test(path))
      throw Error("Invalid GitHub Trending repository");
    const name = path.slice(1);
    const identity = name.toLowerCase();
    if (seen.has(identity)) throw Error("Duplicate GitHub Trending repository");
    seen.add(identity);
    const language = findOne(
      (e) => e.attribs.itemprop === "programmingLanguage",
      children,
    );
    const stars = findOne(
      (e) => e.attribs.href === path + "/stargazers",
      children,
    );
    const total = stars && textContent(stars).trim();
    const today = getElementsByTagName("span", children)
      .map(
        (span) =>
          textContent(span)
            .trim()
            .match(/^([\d,]+)\s+stars? today$/i)?.[1],
      )
      .find(Boolean);
    const activity = [
      language && textContent(language).trim(),
      total && /^[\d,]+$/.test(total) && total + " stars",
      today && today + " stars today",
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      // Match the gateway identity so selections and saved feeds survive refreshes.
      id: createHash("sha256").update(identity).digest("hex").slice(0, 24),
      channel: "repos",
      source: "GitHub",
      title: name,
      headline: name,
      product: name.split("/")[1],
      url: "https://github.com" + path,
      rank: index + 1,
      section: "GitHub Trending · Daily",
      sourceChecked: checked,
      byline: "GitHub Trending",
      activity,
      summary: "",
      topics: [],
      insight: "",
    };
  });
}

export async function loadTrending() {
  const response = await fetch(dailyUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw Error("GitHub Trending unavailable");
  return parseTrending(await response.text(), Date.now());
}

export function repositoryBoard(
  daily: Story[] | undefined,
  previous: Story[],
  picks: Story[],
) {
  if (daily) {
    const screened = new Map(picks.map((s) => [s.id, s]));
    return daily.map((repo) => {
      // Reuse only reviewed text. All metrics come from the same daily page.
      const copy = screened.get(repo.id);
      return copy
        ? {
            ...repo,
            summary: copy.summary,
            topics: copy.topics,
            insight: copy.insight,
          }
        : repo;
    });
  }
  const cached = previous.filter((s) => s.channel === "repos" && s.rank);
  if (cached.length) return cached.map((s) => ({ ...s, stale: true }));
  // The gateway screens and truncates its own provider list. It cannot stand
  // in for the daily chart, even when its partial flag is false.
  return picks.map((s) => ({
    ...s,
    rank: undefined,
    debut: undefined,
    change: undefined,
    section: "AgentRouter picks · Daily chart unavailable",
    partial: true,
  }));
}
