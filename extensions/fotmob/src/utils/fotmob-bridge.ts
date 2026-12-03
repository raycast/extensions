import type { EspnMatch } from "@/types/match-day";
import type { MatchSuggestPayload, SearchResponse } from "@/types/search";
import type { MatchFixture } from "@/types/team-detail";
import { fetchTeamPageData } from "@/utils/fotmob-client";

// Match Day lists ESPN matches, but match and team details come from FotMob. This finds
// the FotMob ids for an ESPN match on demand: FotMob's search first, then the team's
// FotMob fixture list, matched by kickoff time.

export type FotmobMatchRef = {
  matchId: string;
  homeTeamId?: string;
  awayTeamId?: string;
};

const KICKOFF_TOLERANCE_MS = 3 * 60 * 60 * 1000;
const CLUB_TOKENS = new Set(["fc", "sc", "cf", "afc", "cd", "ac", "sv", "fk", "club", "de", "cp", "sk", "bk", "if"]);
const cache = new Map<string, FotmobMatchRef | null>();

function nameCandidates(name: string): string[] {
  const words = name.split(/\s+/).filter(Boolean);
  const withoutClubTokens = words.filter((word) => !CLUB_TOKENS.has(word.toLowerCase().replace(/\./g, "")));
  const longest = [...withoutClubTokens].sort((a, b) => b.length - a.length)[0];
  return Array.from(
    new Set([name, withoutClubTokens.join(" "), withoutClubTokens[0], longest].filter((n): n is string => !!n)),
  ).filter((n) => n.length >= 3);
}

function isNear(utcA: string, utcB: string) {
  return Math.abs(new Date(utcA).getTime() - new Date(utcB).getTime()) <= KICKOFF_TOLERANCE_MS;
}

async function search(term: string): Promise<SearchResponse | undefined> {
  const response = await fetch(`https://apigw.fotmob.com/searchapi/suggest?term=${encodeURIComponent(term)}&lang=en`);
  if (!response.ok) return undefined;
  return (await response.json()) as SearchResponse;
}

function fromSuggest(payload: MatchSuggestPayload): FotmobMatchRef {
  return { matchId: payload.id, homeTeamId: payload.homeTeamId, awayTeamId: payload.awayTeamId };
}

async function findInTeamFixtures(teamId: string, utcTime: string): Promise<FotmobMatchRef | undefined> {
  const team = await fetchTeamPageData<{ fixtures?: { allFixtures?: { fixtures?: MatchFixture[] } } }>(teamId);
  const fixture = team.fixtures?.allFixtures?.fixtures?.find(
    (f) => f.status?.utcTime && isNear(f.status.utcTime, utcTime),
  );
  if (!fixture) return undefined;
  return { matchId: `${fixture.id}`, homeTeamId: `${fixture.home.id}`, awayTeamId: `${fixture.away.id}` };
}

export async function resolveFotmobMatch(match: EspnMatch): Promise<FotmobMatchRef | undefined> {
  const cached = cache.get(match.id);
  if (cached !== undefined) return cached ?? undefined;

  const triedTeams = new Set<string>();
  for (const side of [match.home, match.away]) {
    for (const term of nameCandidates(side.name)) {
      const result = await search(term);
      if (!result) continue;

      const suggested = (result.matchSuggest ?? [])
        .flatMap((section) => section.options)
        .find((option) => isNear(option.payload.matchDate, match.utcTime));
      if (suggested) {
        const ref = fromSuggest(suggested.payload);
        cache.set(match.id, ref);
        return ref;
      }

      // Women's sides share the name with a " (W)" suffix; skip them unless ESPN's name says so.
      const teams = (result.teamSuggest ?? [])
        .flatMap((section) => section.options)
        .filter((option) => !option.text.includes("(W)") || side.name.includes("(W)"))
        .slice(0, 2);

      for (const team of teams) {
        if (triedTeams.has(team.payload.id)) continue;
        triedTeams.add(team.payload.id);
        try {
          const ref = await findInTeamFixtures(team.payload.id, match.utcTime);
          if (ref) {
            cache.set(match.id, ref);
            return ref;
          }
        } catch {
          // A team page that fails to load just means this candidate is skipped.
        }
      }

      if (teams.length > 0) break;
    }
  }

  cache.set(match.id, null);
  return undefined;
}
