import { getPreferenceValues, OAuth } from "@raycast/api";
import { getJson, HttpError } from "../../lib/http";
import { FantasyLeagueConfig } from "../../lib/storage";
import { DiscoveredLeague, FantasyMatchup, FantasySnapshot, FantasyTeam, MatchupPlayers } from "./types";

const AUTH_URL = "https://api.login.yahoo.com/oauth2/request_auth";
const TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token";
const API = "https://fantasysports.yahooapis.com/fantasy/v2";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Yahoo Fantasy",
  description: "Connect your Yahoo account to read your fantasy leagues.",
});

function credentials() {
  const { yahooClientId, yahooClientSecret } = getPreferenceValues<Preferences>();
  if (!yahooClientId || !yahooClientSecret) {
    throw new Error("Add your Yahoo Client ID and Client Secret in the extension preferences first.");
  }
  return { clientId: yahooClientId, clientSecret: yahooClientSecret };
}

async function tokenRequest(params: Record<string, string>): Promise<OAuth.TokenResponse> {
  const { clientId, clientSecret } = credentials();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
  });
  if (!res.ok) throw new HttpError(res.status, `Yahoo sign-in failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as OAuth.TokenResponse;
}

let refreshing: Promise<string | undefined> | undefined;

/** Returns a new access token, or undefined when Yahoo no longer accepts the refresh token. Other failures keep the sign-in. */
async function refreshTokens(refreshToken: string): Promise<string | undefined> {
  try {
    const refreshed = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
    // Yahoo does not always return a new refresh token; keep the old one.
    await client.setTokens({ ...refreshed, refresh_token: refreshed.refresh_token ?? refreshToken });
    return refreshed.access_token;
  } catch (e) {
    if (!(e instanceof HttpError) || (e.status !== 400 && e.status !== 401)) throw e;
    // A widget or the menu bar may have refreshed at the same moment.
    const latest = await client.getTokens();
    if (latest?.accessToken && !latest.isExpired()) return latest.accessToken;
    await client.removeTokens();
    return undefined;
  }
}

export const YAHOO_SIGNED_OUT = "Signed out of Yahoo. Sign in again with Add Fantasy League → Yahoo.";

/**
 * Returns an access token, refreshing it when it has expired.
 * Only `interactive` calls may open Yahoo's sign-in page: they must come from a user action such as
 * submitting Add Fantasy League. Widgets, the menu bar and list refreshes run without one, so they
 * only reuse stored tokens and fail with YAHOO_SIGNED_OUT instead.
 */
async function authorize(interactive: boolean): Promise<string> {
  const tokens = await client.getTokens();
  if (tokens?.accessToken && !tokens.isExpired()) return tokens.accessToken;

  if (tokens?.refreshToken) {
    // Requests run in parallel, so they share one refresh: Yahoo may reject a second use of the same token.
    refreshing ??= refreshTokens(tokens.refreshToken).finally(() => {
      refreshing = undefined;
    });
    const accessToken = await refreshing;
    if (accessToken) return accessToken;
  }

  if (!interactive) throw new Error(YAHOO_SIGNED_OUT);

  const { clientId } = credentials();
  const request = await client.authorizationRequest({ endpoint: AUTH_URL, clientId, scope: "fspt-r" });
  const { authorizationCode } = await client.authorize(request);
  const fresh = await tokenRequest({
    grant_type: "authorization_code",
    code: authorizationCode,
    redirect_uri: request.redirectURI,
    code_verifier: request.codeVerifier,
  });
  await client.setTokens(fresh);
  return fresh.access_token;
}

export async function signOutYahoo() {
  await client.removeTokens();
}

async function yahoo(path: string, interactive = false): Promise<unknown> {
  const token = await authorize(interactive);
  const sep = path.includes("?") ? "&" : "?";
  const data = await getJson<{ fantasy_content: unknown }>(`${API}/${path}${sep}format=json`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return data.fantasy_content;
}

/* Yahoo's JSON nests entities as arrays of single-key objects and collections as {"0": …, "1": …, count}.
   These two helpers turn both into plain objects and arrays. */

type Obj = Record<string, unknown>;

function merge(x: unknown): Obj {
  if (Array.isArray(x)) return x.reduce<Obj>((acc, item) => ({ ...acc, ...merge(item) }), {});
  return x && typeof x === "object" ? (x as Obj) : {};
}

function collection(x: unknown, name: string): Obj[] {
  if (!x || typeof x !== "object") return [];
  return Object.entries(x as Obj)
    .filter(([k]) => /^\d+$/.test(k))
    .map(([, v]) => merge((v as Obj)[name]));
}

const num = (v: unknown) => (v === undefined || v === null || v === "" ? 0 : Number(v));

export const YAHOO_GAMES = [
  { value: "nfl", title: "Football" },
  { value: "nba", title: "Basketball" },
  { value: "mlb", title: "Baseball" },
  { value: "nhl", title: "Hockey" },
];

export async function discoverYahooLeagues(game: string): Promise<DiscoveredLeague[]> {
  const content = merge(await yahoo(`users;use_login=1/games;game_codes=${game}/leagues;out=teams`, true));
  const user = collection(content.users, "user")[0];
  const games = collection(user?.games, "game");
  // Most recent season first.
  games.sort((a, b) => num(b.season) - num(a.season));
  return games.flatMap((g) =>
    collection(g.leagues, "league").map((l) => {
      const mine = collection(l.teams, "team").find((t) => num(t.is_owned_by_current_login) === 1);
      return {
        leagueId: String(l.league_key),
        name: String(l.name),
        sport: game,
        season: String(l.season ?? g.season),
        myTeamId: mine ? String(mine.team_key) : undefined,
        avatar: typeof l.logo_url === "string" && l.logo_url ? l.logo_url : undefined,
      };
    }),
  );
}

function mapTeam(t: Obj): FantasyTeam {
  const standings = merge(t.team_standings);
  const totals = merge(standings.outcome_totals);
  const manager = merge((t.managers as Obj[] | undefined)?.[0]?.manager);
  const logos = t.team_logos as { team_logo?: { url?: string } }[] | undefined;
  return {
    id: String(t.team_key),
    name: String(t.name),
    owner: typeof manager.nickname === "string" ? manager.nickname : undefined,
    avatar: logos?.[0]?.team_logo?.url,
    wins: num(totals.wins),
    losses: num(totals.losses),
    ties: num(totals.ties),
    pointsFor: num(standings.points_for ?? merge(t.team_points).total),
    pointsAgainst: standings.points_against !== undefined ? num(standings.points_against) : undefined,
    rank: standings.rank ? num(standings.rank) : undefined,
  };
}

export async function fetchYahooSnapshot(cfg: FantasyLeagueConfig): Promise<FantasySnapshot> {
  const [standingsRaw, boardRaw] = await Promise.all([
    yahoo(`league/${cfg.leagueId}/standings`),
    yahoo(`league/${cfg.leagueId}/scoreboard`),
  ]);
  const standingsLeague = merge(merge(standingsRaw).league);
  const boardLeague = merge(merge(boardRaw).league);

  const teams = collection(merge(standingsLeague.standings).teams, "team").map(mapTeam);

  const scoreboard = merge(boardLeague.scoreboard);
  const matchupsObj = merge(scoreboard["0"]).matchups;
  const matchups: FantasyMatchup[] = collection(matchupsObj, "matchup").map((m, i) => ({
    id: String(i),
    sides: collection(merge(m["0"]).teams, "team").map((t) => ({
      teamId: String(t.team_key),
      score: num(merge(t.team_points).total),
      projected: t.team_projected_points ? num(merge(t.team_projected_points).total) : undefined,
    })),
  }));

  return {
    leagueName: String(standingsLeague.name ?? cfg.name),
    inSeason: num(standingsLeague.is_finished) !== 1 && standingsLeague.draft_status === "postdraft",
    week: num(scoreboard.week ?? standingsLeague.current_week) || undefined,
    teams,
    matchups,
    url: typeof standingsLeague.url === "string" ? standingsLeague.url : undefined,
  };
}

const YAHOO_RESERVE_SLOTS = new Set(["BN", "IR", "IR+", "IL", "IL+", "NA", "DL"]);

export async function fetchYahooPlayers(snap: FantasySnapshot, matchup: FantasyMatchup): Promise<MatchupPlayers> {
  const week = snap.week ? `;week=${snap.week}` : "";
  const stats = snap.week ? `;type=week;week=${snap.week}` : "";
  const sides = await Promise.all(
    matchup.sides.map(async ({ teamId }) => {
      const team = merge(merge(await yahoo(`team/${teamId}/roster${week}/players/stats${stats}`)).team);
      const roster = merge(team.roster);
      const players = collection(merge(roster["0"]).players, "player").map((p) => {
        const slot = merge(p.selected_position).position;
        const total = merge(p.player_points).total;
        return {
          id: String(p.player_key),
          name: String(merge(p.name).full ?? p.player_key),
          slot: typeof slot === "string" ? slot : undefined,
          position: typeof p.display_position === "string" ? p.display_position : undefined,
          proTeam: typeof p.editorial_team_abbr === "string" ? p.editorial_team_abbr.toUpperCase() : undefined,
          points: total === undefined ? undefined : num(total),
          starter: !YAHOO_RESERVE_SLOTS.has(String(slot)),
        };
      });
      return [teamId, players] as const;
    }),
  );
  return Object.fromEntries(sides);
}
