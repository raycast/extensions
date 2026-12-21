import { Cache } from "@raycast/api";
import { getJson } from "../../lib/http";
import { FantasyLeagueConfig } from "../../lib/storage";
import { DiscoveredLeague, FantasyMatchup, FantasySnapshot, FantasyTeam, MatchupPlayers } from "./types";

const API = "https://api.sleeper.app/v1";
const avatarUrl = (id?: string | null) => (id ? `https://sleepercdn.com/avatars/thumbs/${id}` : undefined);

export const SLEEPER_SPORTS = [
  { value: "nfl", title: "Football (NFL)" },
  { value: "nba", title: "Basketball (NBA)" },
];

interface SleeperUser {
  user_id: string;
  display_name: string;
  avatar?: string | null;
  metadata?: { team_name?: string; avatar?: string };
}
interface SleeperLeague {
  league_id: string;
  name: string;
  season: string;
  sport: string;
  avatar?: string | null;
  status: string;
  roster_positions?: string[];
  settings?: { playoff_week_start?: number; leg?: number; last_scored_leg?: number };
}
interface SleeperRoster {
  roster_id: number;
  owner_id: string | null;
  settings: {
    wins?: number;
    losses?: number;
    ties?: number;
    fpts?: number;
    fpts_decimal?: number;
    fpts_against?: number;
    fpts_against_decimal?: number;
  };
}
interface SleeperMatchup {
  roster_id: number;
  matchup_id: number | null;
  points?: number;
  custom_points?: number | null;
  starters?: string[] | null;
  players?: string[] | null;
  players_points?: Record<string, number> | null;
}
interface SleeperState {
  week: number;
  display_week?: number;
  season: string;
  season_type: string;
}

export async function getSleeperState(sport: string): Promise<SleeperState> {
  return getJson<SleeperState>(`${API}/state/${sport}`);
}

export async function discoverSleeperLeagues(
  username: string,
  sport: string,
  season?: string,
): Promise<DiscoveredLeague[]> {
  const user = await getJson<SleeperUser | null>(`${API}/user/${encodeURIComponent(username.trim())}`);
  if (!user?.user_id) throw new Error(`Sleeper user "${username}" not found`);
  const year = season || (await getSleeperState(sport)).season;
  const leagues = await getJson<SleeperLeague[] | null>(`${API}/user/${user.user_id}/leagues/${sport}/${year}`);
  if (!leagues?.length) return [];
  return Promise.all(
    leagues.map(async (l) => {
      const rosters = await getJson<SleeperRoster[]>(`${API}/league/${l.league_id}/rosters`);
      const mine = rosters.find((r) => r.owner_id === user.user_id);
      return {
        leagueId: l.league_id,
        name: l.name,
        sport,
        season: l.season,
        myTeamId: mine ? String(mine.roster_id) : undefined,
        avatar: avatarUrl(l.avatar),
      };
    }),
  );
}

const pts = (whole?: number, dec?: number) => (whole ?? 0) + (dec ?? 0) / 100;

export async function fetchSleeperSnapshot(cfg: FantasyLeagueConfig): Promise<FantasySnapshot> {
  const [league, rosters, users, state] = await Promise.all([
    getJson<SleeperLeague>(`${API}/league/${cfg.leagueId}`),
    getJson<SleeperRoster[]>(`${API}/league/${cfg.leagueId}/rosters`),
    getJson<SleeperUser[]>(`${API}/league/${cfg.leagueId}/users`),
    getSleeperState(cfg.sport),
  ]);
  const userById = new Map(users.map((u) => [u.user_id, u]));

  const teams: FantasyTeam[] = rosters.map((r) => {
    const u = r.owner_id ? userById.get(r.owner_id) : undefined;
    return {
      id: String(r.roster_id),
      name: u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`,
      owner: u?.display_name,
      avatar: u?.metadata?.avatar || avatarUrl(u?.avatar),
      wins: r.settings.wins ?? 0,
      losses: r.settings.losses ?? 0,
      ties: r.settings.ties ?? 0,
      pointsFor: pts(r.settings.fpts, r.settings.fpts_decimal),
      pointsAgainst: pts(r.settings.fpts_against, r.settings.fpts_against_decimal),
    };
  });

  // Past seasons: show the final week that was scored instead of the live NFL week.
  const isCurrent = league.season === state.season;
  const week = isCurrent
    ? Math.max(1, state.display_week ?? state.week)
    : (league.settings?.last_scored_leg ?? league.settings?.leg ?? 1);

  let matchups: FantasyMatchup[] = [];
  if (league.status !== "pre_draft" && league.status !== "drafting") {
    const raw = await getJson<SleeperMatchup[] | null>(`${API}/league/${cfg.leagueId}/matchups/${week}`);
    const byId = new Map<number, SleeperMatchup[]>();
    for (const m of raw ?? []) {
      if (m.matchup_id == null) continue;
      byId.set(m.matchup_id, [...(byId.get(m.matchup_id) ?? []), m]);
    }
    matchups = [...byId.entries()].map(([id, sides]) => ({
      id: String(id),
      sides: sides.map((s) => ({ teamId: String(s.roster_id), score: s.custom_points ?? s.points ?? 0 })),
    }));
  }

  return {
    leagueName: league.name,
    // Sleeper statuses: pre_draft, drafting, in_season, post_season, complete.
    inSeason: isCurrent && (league.status === "in_season" || league.status === "post_season"),
    week,
    teams,
    matchups,
    url: `https://sleeper.com/leagues/${cfg.leagueId}`,
  };
}

/* ---------- player scores ---------- */

type PlayerInfo = [name: string, position: string, team: string];
type PlayerIndex = Record<string, PlayerInfo>;

const playerCache = new Cache({ namespace: "sleeper-players" });
const DAY_MS = 24 * 60 * 60 * 1000;

/** Sleeper only returns its whole player list (about 15 MB) and asks for at most one download a day, so keep the few fields we show. */
async function getPlayerIndex(sport: string): Promise<PlayerIndex> {
  const raw = playerCache.get(sport);
  const cached = raw ? (JSON.parse(raw) as { at: number; players: PlayerIndex }) : undefined;
  if (cached && Date.now() - cached.at < DAY_MS) return cached.players;
  try {
    const all = await getJson<
      Record<
        string,
        { full_name?: string; first_name?: string; last_name?: string; position?: string | null; team?: string | null }
      >
    >(`${API}/players/${sport}`);
    const players: PlayerIndex = {};
    for (const [id, p] of Object.entries(all)) {
      const name = p.full_name || [p.first_name, p.last_name].filter(Boolean).join(" ");
      if (name) players[id] = [name, p.position ?? "", p.team ?? ""];
    }
    playerCache.set(sport, JSON.stringify({ at: Date.now(), players }));
    return players;
  } catch (e) {
    if (cached) return cached.players;
    throw e;
  }
}

const NON_STARTING_SLOTS = new Set(["BN", "IR", "TAXI"]);
const slotLabel = (slot?: string) => slot?.replace("SUPER_FLEX", "SFLEX").replace("_", " ");

export async function fetchSleeperPlayers(
  cfg: FantasyLeagueConfig,
  snap: FantasySnapshot,
  matchup: FantasyMatchup,
): Promise<MatchupPlayers> {
  const [league, raw, index] = await Promise.all([
    getJson<SleeperLeague>(`${API}/league/${cfg.leagueId}`),
    getJson<SleeperMatchup[] | null>(`${API}/league/${cfg.leagueId}/matchups/${snap.week ?? 1}`),
    getPlayerIndex(cfg.sport),
  ]);
  const slots = (league.roster_positions ?? []).filter((p) => !NON_STARTING_SLOTS.has(p));

  const result: MatchupPlayers = {};
  for (const { teamId } of matchup.sides) {
    const side = raw?.find((m) => String(m.roster_id) === teamId);
    const starters = side?.starters ?? [];
    const player = (id: string, starter: boolean, slot?: string) => {
      const [name, position, proTeam] = index[id] ?? [`Player ${id}`, "", ""];
      return { id, name, position, proTeam, slot: slotLabel(slot), points: side?.players_points?.[id], starter };
    };
    result[teamId] = [
      // Sleeper marks an unfilled lineup slot with "0".
      ...starters.map((id, i) =>
        id === "0"
          ? { id: `empty-${i}`, name: "Empty slot", slot: slotLabel(slots[i]), starter: true }
          : player(id, true, slots[i]),
      ),
      ...(side?.players ?? []).filter((id) => !starters.includes(id)).map((id) => player(id, false)),
    ];
  }
  return result;
}
