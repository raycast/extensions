import { getJson } from "../lib/http";
import { LeagueDef } from "../lib/leagues";
import { BASE, formatStart, GameState } from "./espn";

export interface BoxSide {
  name: string;
  abbreviation: string;
  logo?: string;
  record?: string;
  score?: string;
  /** Points per quarter, inning, period or half */
  periods: string[];
}

/** One table of player stats, e.g. Detroit's passing. */
export interface StatTable {
  title: string;
  columns: string[];
  rows: { player: string; stats: string[] }[];
}

export interface BoxScore {
  state: GameState;
  detail: string;
  venue?: string;
  url?: string;
  away: BoxSide;
  home: BoxSide;
  goals: string[];
  players: StatTable[];
  /** Label, away value, home value */
  teamStats: [label: string, away: string, home: string][];
}

interface RawSummary {
  header: {
    links?: { href: string }[];
    competitions: {
      date: string;
      timeValid?: boolean;
      status: { type: { state: GameState; shortDetail?: string } };
      competitors: {
        homeAway: "home" | "away";
        score?: string;
        team: { id: string; displayName: string; abbreviation?: string; logos?: { href: string }[] };
        record?: { type?: string; summary?: string; displayValue?: string }[];
        linescores?: { displayValue?: string }[];
      }[];
    }[];
  };
  boxscore?: {
    teams?: { team: { id: string }; statistics?: { name?: string; label?: string; displayValue?: string }[] }[];
    players?: {
      team: { id: string };
      statistics?: {
        name?: string;
        type?: string;
        labels?: string[];
        athletes?: { athlete?: { displayName?: string }; didNotPlay?: boolean; stats?: string[] }[];
      }[];
    }[];
  };
  gameInfo?: { venue?: { fullName?: string } };
  keyEvents?: { scoringPlay?: boolean; clock?: { displayValue?: string }; shortText?: string; text?: string }[];
}

/** Columns shown for each group of player stats. ESPN sends up to 21, more than fit. Groups not listed here are skipped. */
const PLAYER_COLUMNS: Record<string, Record<string, string[]>> = {
  football: {
    passing: ["C/ATT", "YDS", "TD", "INT", "SACKS", "RTG"],
    rushing: ["CAR", "YDS", "AVG", "TD", "LONG"],
    receiving: ["REC", "TGTS", "YDS", "AVG", "TD", "LONG"],
    defensive: ["TOT", "SOLO", "SACKS", "TFL", "PD", "TD"],
    interceptions: ["INT", "YDS", "TD"],
    kicking: ["FG", "LONG", "XP", "PTS"],
  },
  basketball: { "": ["MIN", "PTS", "REB", "AST", "FG", "3PT", "FT", "+/-"] },
  hockey: {
    forwards: ["G", "A", "+/-", "SOG", "HT", "BS", "TOI"],
    defenses: ["G", "A", "+/-", "SOG", "HT", "BS", "TOI"],
    goalies: ["SV", "SA", "GA", "SV%", "TOI"],
  },
  baseball: {
    batting: ["AB", "R", "H", "RBI", "HR", "BB", "K", "AVG"],
    pitching: ["IP", "H", "R", "ER", "BB", "K", "HR", "ERA"],
  },
};

const TEAM_STATS: Record<string, string[]> = {
  football: [
    "Total Yards",
    "Passing",
    "Rushing",
    "1st Downs",
    "3rd down efficiency",
    "Turnovers",
    "Penalties",
    "Possession",
  ],
  basketball: ["FG", "3PT", "FT", "Rebounds", "Assists", "Steals", "Blocks", "Turnovers"],
  hockey: ["Shots", "Power Play Goals", "Power Play Opportunities", "Faceoffs Won", "Hits", "Penalty Minutes"],
  soccer: ["Possession", "SHOTS", "ON GOAL", "Corner Kicks", "Fouls", "Offsides", "Yellow Cards", "Red Cards", "Saves"],
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();

export async function fetchBoxScore(league: LeagueDef, eventId: string): Promise<BoxScore> {
  const data = await getJson<RawSummary>(`${BASE}/${league.sport}/${league.league}/summary?event=${eventId}`);
  const comp = data.header.competitions[0];
  const away = comp?.competitors.find((c) => c.homeAway === "away");
  const home = comp?.competitors.find((c) => c.homeAway === "home");
  if (!comp || !away || !home) throw new Error("ESPN has no details for this game.");

  const side = (c: typeof away): BoxSide => {
    const record = c.record?.find((r) => r.type === "total") ?? c.record?.[0];
    return {
      name: c.team.displayName,
      abbreviation: c.team.abbreviation ?? c.team.displayName,
      logo: c.team.logos?.[0]?.href,
      record: record?.summary ?? record?.displayValue,
      score: c.score,
      periods: (c.linescores ?? []).map((l) => l.displayValue ?? "–"),
    };
  };

  const { state, shortDetail } = comp.status.type;
  const columnsByGroup = PLAYER_COLUMNS[league.sport] ?? {};
  const groups = [away, home].map(
    (c) => data.boxscore?.players?.find((p) => p.team.id === c.team.id)?.statistics ?? [],
  );

  // Both teams' tables for a group sit together: DET passing, MIN passing, DET rushing…
  const players = Object.entries(columnsByGroup).flatMap(([group, wanted]) =>
    [away, home].flatMap((c, i): StatTable[] => {
      const raw = groups[i].find((g) => (g.name ?? g.type ?? "") === group);
      const labels = raw?.labels ?? [];
      const columns = wanted.filter((w) => labels.includes(w));
      const rows = (raw?.athletes ?? [])
        .filter((a) => !a.didNotPlay && a.stats?.length)
        .map((a) => ({
          player: a.athlete?.displayName ?? "Unknown",
          stats: columns.map((col) => a.stats?.[labels.indexOf(col)] || "–"),
        }));
      const abbreviation = c.team.abbreviation ?? c.team.displayName;
      return rows.length ? [{ title: `${abbreviation} ${capitalize(group)}`.trim(), columns, rows }] : [];
    }),
  );

  const statsOf = (c: typeof away) =>
    new Map(
      (data.boxscore?.teams?.find((t) => t.team.id === c.team.id)?.statistics ?? [])
        .filter((s) => s.displayValue !== undefined)
        .map((s) => [s.label ?? s.name ?? "", s.displayValue as string]),
    );
  const awayStats = statsOf(away);
  const homeStats = statsOf(home);
  // Before a game ESPN sends season averages instead, which are all worth showing.
  const labels =
    state === "pre"
      ? [...awayStats.keys()].slice(0, 10)
      : (TEAM_STATS[league.sport] ?? []).filter((l) => awayStats.has(l));

  return {
    state,
    detail: state === "pre" ? formatStart(new Date(comp.date), comp.timeValid !== false) : (shortDetail ?? "Live"),
    venue: data.gameInfo?.venue?.fullName,
    url: data.header.links?.[0]?.href,
    away: side(away),
    home: side(home),
    goals: (data.keyEvents ?? [])
      .filter((e) => e.scoringPlay)
      .map((e) => [e.clock?.displayValue, e.shortText ?? e.text].filter(Boolean).join(" ")),
    players,
    teamStats: labels.map((l) => [
      /^[A-Z ]{4,}$/.test(l) ? capitalize(l) : l,
      awayStats.get(l) ?? "–",
      homeStats.get(l) ?? "–",
    ]),
  };
}
