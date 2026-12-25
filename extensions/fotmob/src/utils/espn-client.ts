import type { EspnMatch, EspnMatchDay, EspnMatchDayLeague, EspnTeam } from "@/types/match-day";
import { type JsonRecord, getRecord, getString, isRecord } from "@/utils/fotmob-client";

// FotMob's match list (/api/data/matches) needs a signed `x-mas` header since late 2026,
// so Match Day reads ESPN's public soccer scoreboard instead. One ESPN day runs on US
// time, so the days either side are fetched too and matches are kept by local date.
const ESPN_SCOREBOARD_URL = "https://site.web.api.espn.com/apis/v2/scoreboard/header";

// ESPN league slug -> FotMob league id, so FotMob favorites still sort first.
// Each pair was checked against both sites (2026-12-03).
const ESPN_TO_FOTMOB_LEAGUE: Record<string, number> = {
  "eng.1": 47,
  "eng.2": 48,
  "eng.fa": 132,
  "eng.league_cup": 133,
  "esp.1": 87,
  "esp.copa_del_rey": 138,
  "ita.1": 55,
  "ita.coppa_italia": 141,
  "ger.1": 54,
  "ger.dfb_pokal": 209,
  "fra.1": 53,
  "fra.coupe_de_france": 134,
  "ned.1": 57,
  "ned.cup": 235,
  "por.1": 61,
  "sco.1": 64,
  "bel.1": 40,
  "tur.1": 71,
  "den.1": 46,
  "nor.1": 59,
  "usa.1": 130,
  "mex.1": 230,
  "ksa.1": 536,
  "arg.1": 112,
  "bra.1": 268,
  "uefa.champions": 42,
  "uefa.europa": 73,
  "uefa.europa.conf": 10216,
  "uefa.euro": 50,
  "fifa.world": 77,
  "conmebol.america": 44,
  "conmebol.libertadores": 45,
  "caf.nations": 289,
};

export function getFotmobLeagueId(espnSlug: string): number | undefined {
  return ESPN_TO_FOTMOB_LEAGUE[espnSlug];
}

function formatEspnDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}${month}${day}`;
}

function isSameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function parseScore(value: unknown): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  return undefined;
}

function toTeam(competitor: JsonRecord | undefined): EspnTeam {
  return {
    id: getString(competitor?.id),
    name: getString(competitor?.displayName) || getString(competitor?.name) || "Unknown",
    logo: getString(competitor?.logo) || undefined,
    score: parseScore(competitor?.score),
  };
}

function toMatch(event: JsonRecord, womens: boolean): EspnMatch | undefined {
  const competitors = Array.isArray(event.competitors) ? event.competitors.filter(isRecord) : [];
  const home = competitors.find((c) => c.homeAway === "home");
  const away = competitors.find((c) => c.homeAway === "away");
  const utcTime = getString(event.date);
  if (!home || !away || !utcTime) return undefined;

  const statusType = getRecord(getRecord(event, "fullStatus") ?? {}, "type");
  const statusName = getString(statusType?.name);
  const state = getString(event.status) || getString(statusType?.state);

  let status: EspnMatch["status"] = "scheduled";
  if (["STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_ABANDONED", "STATUS_SUSPENDED"].includes(statusName)) {
    status = "postponed";
  } else if (state === "in") {
    status = "live";
  } else if (state === "post") {
    status = "finished";
  }

  const clock = getString(event.clock) || getString(event.summary);
  const shortDetail = getString(statusType?.shortDetail) || getString(event.summary);

  return {
    id: getString(event.id),
    link: getString(event.link) || `https://www.espn.com/soccer/match/_/gameId/${getString(event.id)}`,
    utcTime,
    status,
    detail: status === "live" ? clock : shortDetail,
    womens,
    home: toTeam(home),
    away: toTeam(away),
  };
}

function isWomensLeague(league: JsonRecord) {
  const slug = getString(league.slug);
  return /\bwomen/i.test(getString(league.name)) || /(^|\.)w(\.|$)/.test(slug);
}

async function fetchEspnDay(date: Date): Promise<JsonRecord[]> {
  const url = `${ESPN_SCOREBOARD_URL}?sport=soccer&lang=en&region=us&dates=${formatEspnDate(date)}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`ESPN request failed: ${response.status} ${response.statusText}`);
  }

  const body = (await response.json()) as unknown;
  if (!isRecord(body) || !Array.isArray(body.sports)) return [];
  const soccer = body.sports.find(isRecord);
  return soccer && Array.isArray(soccer.leagues) ? soccer.leagues.filter(isRecord) : [];
}

export async function fetchEspnMatchDay(date: Date): Promise<EspnMatchDay> {
  const days = [-1, 0, 1].map((offset) => {
    const day = new Date(date);
    day.setDate(day.getDate() + offset);
    return day;
  });
  const results = await Promise.allSettled(days.map((day) => fetchEspnDay(day)));
  if (results[1].status === "rejected") {
    throw results[1].reason;
  }

  const leagues = new Map<string, EspnMatchDayLeague>();
  const seen = new Set<string>();

  // Read the requested day first, so leagues keep ESPN's own order for that day (its big
  // competitions first); leagues seen only in the neighbouring days follow.
  for (const result of [results[1], results[0], results[2]]) {
    if (result.status !== "fulfilled") continue;
    for (const league of result.value) {
      const slug = getString(league.slug) || getString(league.id);
      const events = Array.isArray(league.events) ? league.events.filter(isRecord) : [];

      for (const event of events) {
        const match = toMatch(event, isWomensLeague(league));
        if (!match || seen.has(match.id) || !isSameLocalDay(new Date(match.utcTime), date)) continue;
        seen.add(match.id);

        let entry = leagues.get(slug);
        if (!entry) {
          entry = {
            slug,
            name: getString(league.name) || getString(league.abbreviation) || slug,
            fotmobLeagueId: getFotmobLeagueId(slug),
            matches: [],
          };
          leagues.set(slug, entry);
        }
        entry.matches.push(match);
      }
    }
  }

  const sorted = Array.from(leagues.values());
  sorted.forEach((league) =>
    league.matches.sort((a, b) => new Date(a.utcTime).getTime() - new Date(b.utcTime).getTime()),
  );
  return { leagues: sorted, fetchedAt: Date.now() };
}
