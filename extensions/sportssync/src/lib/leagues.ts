export interface LeagueDef {
  /** Stable key, e.g. "football/nfl" */
  key: string;
  sport: string;
  league: string;
  name: string;
  short: string;
}

export const LEAGUES: LeagueDef[] = [
  { sport: "football", league: "nfl", name: "NFL", short: "NFL" },
  { sport: "basketball", league: "nba", name: "NBA", short: "NBA" },
  { sport: "baseball", league: "mlb", name: "MLB", short: "MLB" },
  { sport: "hockey", league: "nhl", name: "NHL", short: "NHL" },
  { sport: "basketball", league: "wnba", name: "WNBA", short: "WNBA" },
  { sport: "football", league: "college-football", name: "College Football", short: "NCAAF" },
  { sport: "basketball", league: "mens-college-basketball", name: "Men's College Basketball", short: "NCAAM" },
  { sport: "basketball", league: "womens-college-basketball", name: "Women's College Basketball", short: "NCAAW" },
  { sport: "soccer", league: "usa.1", name: "MLS", short: "MLS" },
  { sport: "soccer", league: "usa.nwsl", name: "NWSL", short: "NWSL" },
  { sport: "soccer", league: "eng.1", name: "Premier League", short: "EPL" },
  { sport: "soccer", league: "esp.1", name: "La Liga", short: "LALIGA" },
  { sport: "soccer", league: "ger.1", name: "Bundesliga", short: "BUND" },
  { sport: "soccer", league: "ita.1", name: "Serie A", short: "SERA" },
  { sport: "soccer", league: "fra.1", name: "Ligue 1", short: "LIG1" },
  { sport: "soccer", league: "uefa.champions", name: "UEFA Champions League", short: "UCL" },
].map((l) => ({ ...l, key: `${l.sport}/${l.league}` }));

export function leagueByKey(key: string): LeagueDef | undefined {
  return LEAGUES.find((l) => l.key === key);
}
