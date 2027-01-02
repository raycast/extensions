import type { EspnMatch } from "@/types/match-day";
import type { SearchResponse } from "@/types/search";
import type { MatchFixture } from "@/types/team-detail";
import { fetchTeamPageData } from "@/utils/fotmob-client";

// Match Day lists ESPN matches, but match and team details come from FotMob. This finds
// the FotMob ids for an ESPN match on demand: FotMob's search first, then the team's
// FotMob fixture list. A candidate must name the same teams as ESPN (see `isSameMatch`).

export type FotmobMatchRef = {
  matchId: string;
  homeTeamId?: string;
  awayTeamId?: string;
};

type Candidate = FotmobMatchRef & { utcTime: string; homeName: string; awayName: string };

// Both teams named alike: the kickoffs may differ by a rescheduling, up to 3 hours.
const KICKOFF_TOLERANCE_MS = 3 * 60 * 60 * 1000;
// Only one team named alike (sites spell clubs differently): the kickoffs must agree.
const ONE_TEAM_TOLERANCE_MS = 15 * 60 * 1000;
const CLUB_TOKENS = new Set(["fc", "sc", "cf", "afc", "cd", "ac", "sv", "fk", "club", "de", "cp", "sk", "bk", "if"]);
// Tokens that mark a different side of the same club: they must agree on both sites.
const SIDE_MARKERS = /^(w|women|womens|ii|iii|b|reserves|u\d{2})$/;

// A confirmed answer, including "FotMob doesn't list it". Failed requests are not cached.
const cache = new Map<string, FotmobMatchRef | null>();

function tokens(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function sideMarkers(name: string) {
  return tokens(name)
    .filter((t) => SIDE_MARKERS.test(t))
    .map((t) => (t === "women" || t === "womens" ? "w" : t))
    .sort()
    .join(" ");
}

// In a women's competition ESPN leaves "(W)" off the names, and so do FotMob's team
// fixtures and match pages (its search keeps it), so "W" is not compared there.
export function isSameTeam(espnName: string, fotmobName: string, womens = false): boolean {
  const markers = (name: string) =>
    womens
      ? sideMarkers(name)
          .split(" ")
          .filter((m) => m && m !== "w")
          .join(" ")
      : sideMarkers(name);
  if (markers(espnName) !== markers(fotmobName)) return false;
  const a = tokens(espnName).filter((t) => !CLUB_TOKENS.has(t) && !SIDE_MARKERS.test(t));
  const b = tokens(fotmobName).filter((t) => !CLUB_TOKENS.has(t) && !SIDE_MARKERS.test(t));
  if (a.length === 0 || b.length === 0) return false;
  if (a.join(" ") === b.join(" ")) return true;
  const shared = a.filter((t) => t.length >= 4 && b.includes(t));
  return shared.length > 0;
}

export function isSameMatch(match: EspnMatch, candidate: Candidate): boolean {
  const gap = Math.abs(new Date(candidate.utcTime).getTime() - new Date(match.utcTime).getTime());
  const home = isSameTeam(match.home.name, candidate.homeName, match.womens);
  const away = isSameTeam(match.away.name, candidate.awayName, match.womens);
  if (home && away) return gap <= KICKOFF_TOLERANCE_MS;
  if (home || away) return gap <= ONE_TEAM_TOLERANCE_MS;
  return false;
}

function nameCandidates(name: string): string[] {
  const words = name.split(/\s+/).filter(Boolean);
  const withoutClubTokens = words.filter((word) => !CLUB_TOKENS.has(word.toLowerCase().replace(/\./g, "")));
  const longest = [...withoutClubTokens].sort((a, b) => b.length - a.length)[0];
  return Array.from(
    new Set([name, withoutClubTokens.join(" "), withoutClubTokens[0], longest].filter((n): n is string => !!n)),
  ).filter((n) => n.length >= 3);
}

async function search(term: string): Promise<SearchResponse> {
  const response = await fetch(`https://apigw.fotmob.com/searchapi/suggest?term=${encodeURIComponent(term)}&lang=en`);
  if (!response.ok) {
    throw new Error(`FotMob search failed: ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as SearchResponse;
}

async function teamFixtures(teamId: string): Promise<Candidate[]> {
  const team = await fetchTeamPageData<{ fixtures?: { allFixtures?: { fixtures?: MatchFixture[] } } }>(teamId);
  return (team.fixtures?.allFixtures?.fixtures ?? [])
    .filter((f) => f.status?.utcTime)
    .map((f) => ({
      matchId: `${f.id}`,
      homeTeamId: `${f.home.id}`,
      awayTeamId: `${f.away.id}`,
      utcTime: f.status.utcTime,
      homeName: f.home.name,
      awayName: f.away.name,
    }));
}

function strip({ matchId, homeTeamId, awayTeamId }: Candidate): FotmobMatchRef {
  return { matchId, homeTeamId, awayTeamId };
}

// Resolves to the FotMob match, or undefined when FotMob has no such match. Throws when a
// request failed and nothing was found, so the caller can say so and a later try can retry.
export async function resolveFotmobMatch(match: EspnMatch): Promise<FotmobMatchRef | undefined> {
  const cached = cache.get(match.id);
  if (cached !== undefined) return cached ?? undefined;

  let lastError: unknown;
  const triedTeams = new Set<string>();

  for (const side of [match.home, match.away]) {
    for (const term of nameCandidates(side.name)) {
      let result: SearchResponse;
      try {
        result = await search(term);
      } catch (error) {
        lastError = error;
        continue;
      }

      const suggested = (result.matchSuggest ?? [])
        .flatMap((section) => section.options)
        .map(
          (option): Candidate => ({
            matchId: option.payload.id,
            homeTeamId: option.payload.homeTeamId,
            awayTeamId: option.payload.awayTeamId,
            utcTime: option.payload.matchDate,
            homeName: option.payload.homeName,
            awayName: option.payload.awayName,
          }),
        )
        .find((candidate) => isSameMatch(match, candidate));
      if (suggested) {
        const ref = strip(suggested);
        cache.set(match.id, ref);
        return ref;
      }

      const teams = (result.teamSuggest ?? [])
        .flatMap((section) => section.options)
        .filter((option) => isSameTeam(side.name, option.text.split("|")[0], match.womens))
        .slice(0, 2);

      for (const team of teams) {
        if (triedTeams.has(team.payload.id)) continue;
        triedTeams.add(team.payload.id);
        try {
          const found = (await teamFixtures(team.payload.id)).find((candidate) => isSameMatch(match, candidate));
          if (found) {
            const ref = strip(found);
            cache.set(match.id, ref);
            return ref;
          }
        } catch (error) {
          lastError = error;
        }
      }

      if (teams.length > 0) break;
    }
  }

  if (lastError !== undefined) throw lastError;
  cache.set(match.id, null);
  return undefined;
}
