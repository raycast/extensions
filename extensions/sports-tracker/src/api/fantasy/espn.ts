import { getPreferenceValues } from "@raycast/api";
import { getJson, HttpError } from "../../lib/http";
import { FantasyLeagueConfig } from "../../lib/storage";
import { FantasyMatchup, FantasySnapshot, FantasyTeam } from "./types";

export const ESPN_GAMES = [
  { value: "ffl", title: "Football", site: "football" },
  { value: "fba", title: "Basketball", site: "basketball" },
  { value: "flb", title: "Baseball", site: "baseball" },
  { value: "fhl", title: "Hockey", site: "hockey" },
];

interface RawTeam {
  id: number;
  name?: string;
  location?: string;
  nickname?: string;
  abbrev?: string;
  logo?: string;
  owners?: string[];
  playoffSeed?: number;
  rankCalculatedFinal?: number;
  record?: { overall?: { wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number } };
}
interface RawSide {
  teamId: number;
  totalPoints?: number;
  totalPointsLive?: number;
  totalProjectedPointsLive?: number;
}
interface RawLeague {
  id: number;
  seasonId: number;
  scoringPeriodId?: number;
  status?: {
    currentMatchupPeriod?: number;
    isActive?: boolean;
    latestScoringPeriod?: number;
    finalScoringPeriod?: number;
  };
  settings?: { name?: string };
  members?: { id: string; displayName?: string; firstName?: string; lastName?: string }[];
  teams?: RawTeam[];
  schedule?: { id: number; matchupPeriodId: number; home?: RawSide; away?: RawSide }[];
}

function cookieHeader(): Record<string, string> {
  const { espnS2, espnSwid } = getPreferenceValues<Preferences>();
  if (!espnS2 || !espnSwid) return {};
  return { Cookie: `espn_s2=${espnS2}; SWID=${espnSwid}` };
}

export async function fetchEspnLeague(game: string, leagueId: string, season: string): Promise<RawLeague> {
  const views = ["mTeam", "mSettings", "mStatus", "mMatchupScore", "mLiveScoring"].map((v) => `view=${v}`).join("&");
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/${game}/seasons/${season}/segments/0/leagues/${leagueId}?${views}`;
  try {
    return await getJson<RawLeague>(url, { headers: { ...cookieHeader(), Accept: "application/json" } });
  } catch (e) {
    if (e instanceof HttpError && (e.status === 401 || e.status === 403)) {
      throw new Error(
        "ESPN says this league is private. Add your espn_s2 and SWID cookies in the extension preferences.",
      );
    }
    if (e instanceof HttpError && e.status === 404) throw new Error(`ESPN league ${leagueId} not found for ${season}.`);
    throw e;
  }
}

/** Team id owned by the SWID in preferences, if any. */
export function findMyEspnTeam(league: RawLeague): string | undefined {
  const { espnSwid } = getPreferenceValues<Preferences>();
  if (!espnSwid) return undefined;
  const swid = espnSwid.toUpperCase();
  const team = league.teams?.find((t) => t.owners?.some((o) => o.toUpperCase() === swid));
  return team ? String(team.id) : undefined;
}

function espnInSeason(league: RawLeague): boolean {
  const s = league.status;
  if (!s || s.isActive === false) return false;
  if (s.latestScoringPeriod !== undefined && s.finalScoringPeriod !== undefined) {
    return s.latestScoringPeriod <= s.finalScoringPeriod;
  }
  return true;
}

export function espnLeagueName(league: RawLeague) {
  return league.settings?.name ?? `ESPN League ${league.id}`;
}

export async function fetchEspnSnapshot(cfg: FantasyLeagueConfig): Promise<FantasySnapshot> {
  const league = await fetchEspnLeague(cfg.sport, cfg.leagueId, cfg.season);
  const members = new Map((league.members ?? []).map((m) => [m.id, m]));

  const teams: FantasyTeam[] = (league.teams ?? []).map((t) => {
    const owner = t.owners?.[0] ? members.get(t.owners[0]) : undefined;
    const rec = t.record?.overall;
    return {
      id: String(t.id),
      name: t.name || [t.location, t.nickname].filter(Boolean).join(" ") || t.abbrev || `Team ${t.id}`,
      owner: owner ? owner.displayName || [owner.firstName, owner.lastName].filter(Boolean).join(" ") : undefined,
      avatar: t.logo,
      wins: rec?.wins ?? 0,
      losses: rec?.losses ?? 0,
      ties: rec?.ties ?? 0,
      pointsFor: rec?.pointsFor ?? 0,
      pointsAgainst: rec?.pointsAgainst,
      rank: t.rankCalculatedFinal || t.playoffSeed || undefined,
    };
  });

  const period = league.status?.currentMatchupPeriod ?? 1;
  const score = (s: RawSide) => s.totalPointsLive ?? s.totalPoints ?? 0;
  const matchups: FantasyMatchup[] = (league.schedule ?? [])
    .filter((m) => m.matchupPeriodId === period && m.home)
    .map((m) => ({
      id: String(m.id),
      sides: [m.away, m.home]
        .filter((s): s is RawSide => !!s)
        .map((s) => ({ teamId: String(s.teamId), score: score(s), projected: s.totalProjectedPointsLive })),
    }));

  const site = ESPN_GAMES.find((g) => g.value === cfg.sport)?.site ?? "football";
  return {
    leagueName: espnLeagueName(league),
    inSeason: espnInSeason(league),
    week: period,
    teams,
    matchups,
    url: `https://fantasy.espn.com/${site}/league?leagueId=${cfg.leagueId}&seasonId=${cfg.season}`,
  };
}
