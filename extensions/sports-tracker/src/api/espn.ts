import { getJson } from "../lib/http";
import { LeagueDef } from "../lib/leagues";

export const BASE = "https://site.api.espn.com/apis/site/v2/sports";

export interface Team {
  id: string;
  name: string;
  shortName: string;
  abbreviation: string;
  location?: string;
  logo?: string;
  color?: string;
  url?: string;
}

export type GameState = "pre" | "in" | "post";

export interface GameSide {
  team: Team;
  homeAway: "home" | "away";
  score?: string;
  record?: string;
  winner?: boolean;
}

export interface Game {
  id: string;
  name: string;
  shortName: string;
  date: Date;
  state: GameState;
  /** False for games that ended without a result, such as postponements. */
  completed: boolean;
  /** e.g. "Final", "Q3 4:12", "Sun, Dec 20 at 1:00 PM EST" */
  detail: string;
  home: GameSide;
  away: GameSide;
  venue?: string;
  broadcast?: string;
  url?: string;
}

export interface TeamDetail {
  team: Team;
  record?: string;
  standing?: string;
  nextGame?: Game;
}

/* ---------- raw response types (only the fields we read) ---------- */

interface RawLogo {
  href: string;
  rel?: string[];
}
interface RawTeam {
  id: string;
  displayName: string;
  shortDisplayName?: string;
  abbreviation?: string;
  location?: string;
  logo?: string;
  logos?: RawLogo[];
  color?: string;
  links?: { href: string; rel?: string[] }[];
}
interface RawCompetitor {
  homeAway: "home" | "away";
  winner?: boolean;
  team: RawTeam;
  score?: string | { displayValue?: string; value?: number };
  records?: { summary?: string; type?: string }[];
  record?: { displayValue?: string; type?: string }[];
}
interface RawStatus {
  displayClock?: string;
  period?: number;
  type: { state: GameState; completed?: boolean; detail?: string; shortDetail?: string };
}
interface RawCompetition {
  timeValid?: boolean;
  date?: string;
  status?: RawStatus;
  competitors: RawCompetitor[];
  venue?: { fullName?: string };
  broadcasts?: { names?: string[]; media?: { shortName?: string } }[];
}
interface RawEvent {
  timeValid?: boolean;
  id: string;
  name: string;
  shortName: string;
  date: string;
  status?: RawStatus;
  competitions: RawCompetition[];
  links?: { href: string; rel?: string[] }[];
}

/* ---------- mapping ---------- */

function mapTeam(t: RawTeam): Team {
  const logo = t.logo ?? t.logos?.find((l) => !l.rel?.includes("dark"))?.href ?? t.logos?.[0]?.href;
  return {
    id: t.id,
    name: t.displayName,
    shortName: t.shortDisplayName ?? t.displayName,
    abbreviation: t.abbreviation ?? t.shortDisplayName ?? t.displayName,
    location: t.location,
    logo,
    color: t.color ? `#${t.color}` : undefined,
    url: t.links?.find((l) => l.rel?.includes("clubhouse"))?.href,
  };
}

function mapSide(c: RawCompetitor): GameSide {
  const score = typeof c.score === "string" ? c.score : c.score?.displayValue;
  const record =
    c.records?.find((r) => r.type === "total")?.summary ??
    c.records?.[0]?.summary ??
    c.record?.find((r) => r.type === "total")?.displayValue;
  return { team: mapTeam(c.team), homeAway: c.homeAway, score, record, winner: c.winner };
}

function mapEvent(e: RawEvent): Game | undefined {
  const comp = e.competitions?.[0];
  if (!comp) return undefined;
  const home = comp.competitors.find((c) => c.homeAway === "home");
  const away = comp.competitors.find((c) => c.homeAway === "away");
  if (!home || !away) return undefined;
  const status = comp.status ?? e.status;
  const state = status?.type.state ?? "pre";
  const date = new Date(comp.date ?? e.date);
  const detail =
    state === "pre"
      ? formatStart(date, (comp.timeValid ?? e.timeValid) !== false)
      : (status?.type.shortDetail ?? status?.type.detail ?? (state === "post" ? "Final" : "Live"));
  const broadcast = comp.broadcasts
    ?.map((b) => b.media?.shortName ?? b.names?.join("/"))
    .filter(Boolean)
    .join(", ");
  return {
    id: e.id,
    name: e.name,
    shortName: e.shortName,
    date,
    state,
    completed: status?.type.completed ?? false,
    detail,
    home: mapSide(home),
    away: mapSide(away),
    venue: comp.venue?.fullName,
    broadcast: broadcast || undefined,
    url: e.links?.find((l) => l.rel?.includes("summary") || l.rel?.includes("desktop"))?.href,
  };
}

export function formatStart(date: Date, timeKnown = true): string {
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const time = timeKnown ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "TBD";
  if (sameDay) return `Today ${time}`;
  if (date.toDateString() === tomorrow.toDateString()) return `Tomorrow ${time}`;
  const withinWeek = date.getTime() - now.getTime() < 6 * 24 * 3600 * 1000 && date > now;
  const day = date.toLocaleDateString(
    undefined,
    withinWeek ? { weekday: "short" } : { month: "short", day: "numeric" },
  );
  return `${day} ${time}`;
}

/* ---------- API ---------- */

export async function fetchTeams(league: LeagueDef): Promise<Team[]> {
  const data = await getJson<{ sports: { leagues: { teams: { team: RawTeam }[] }[] }[] }>(
    `${BASE}/${league.sport}/${league.league}/teams?limit=1000`,
  );
  const teams = data.sports?.[0]?.leagues?.[0]?.teams ?? [];
  return teams.map((t) => mapTeam(t.team)).sort((a, b) => a.name.localeCompare(b.name));
}

export async function fetchTeamDetail(league: LeagueDef, teamId: string): Promise<TeamDetail> {
  const data = await getJson<{
    team: RawTeam & {
      record?: { items?: { type: string; summary: string }[] };
      standingSummary?: string;
      nextEvent?: RawEvent[];
    };
  }>(`${BASE}/${league.sport}/${league.league}/teams/${teamId}`);
  const t = data.team;
  return {
    team: mapTeam(t),
    record: t.record?.items?.find((i) => i.type === "total")?.summary ?? t.record?.items?.[0]?.summary,
    standing: t.standingSummary,
    nextGame: t.nextEvent?.[0] ? mapEvent(t.nextEvent[0]) : undefined,
  };
}

export async function fetchSchedule(league: LeagueDef, teamId: string): Promise<Game[]> {
  const data = await getJson<{ events?: RawEvent[] }>(
    `${BASE}/${league.sport}/${league.league}/teams/${teamId}/schedule`,
  );
  return (data.events ?? []).map(mapEvent).filter((g): g is Game => !!g);
}

export async function fetchScoreboard(league: LeagueDef, date?: Date): Promise<Game[]> {
  const params = new URLSearchParams({ limit: "300" });
  if (date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    params.set("dates", `${y}${m}${d}`);
  }
  if (league.league.includes("college")) params.set("groups", league.sport === "football" ? "80" : "50");
  const data = await getJson<{ events?: RawEvent[] }>(`${BASE}/${league.sport}/${league.league}/scoreboard?${params}`);
  return (data.events ?? []).map(mapEvent).filter((g): g is Game => !!g);
}

/** All games of a regular-season NFL week, by default the current one. `week` is undefined outside the regular season. */
export async function fetchNflWeek(week?: number): Promise<{ week?: number; games: Game[] }> {
  const query = week === undefined ? "" : `?seasontype=2&week=${week}`;
  const data = await getJson<{ events?: RawEvent[]; week?: { number?: number }; season?: { type?: number } }>(
    `${BASE}/football/nfl/scoreboard${query}`,
  );
  return {
    week: data.season?.type === 2 ? data.week?.number : undefined,
    games: (data.events ?? []).map(mapEvent).filter((g): g is Game => !!g),
  };
}

/** One-line summary from the perspective of `teamId`, e.g. "KC 21–17 DEN · Q3 4:12" */
export function gameLine(game: Game, teamId?: string): string {
  const us = teamId && game.away.team.id === teamId ? game.away : game.home;
  const them = us === game.home ? game.away : game.home;
  if (game.state === "pre") {
    const sep = us.homeAway === "home" ? "vs" : "@";
    return `${us.team.abbreviation} ${sep} ${them.team.abbreviation} · ${game.detail}`;
  }
  return `${us.team.abbreviation} ${us.score ?? "-"}–${them.score ?? "-"} ${them.team.abbreviation} · ${game.detail}`;
}
