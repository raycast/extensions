export type EspnTeam = {
  id: string;
  name: string;
  logo?: string;
  score?: number;
};

export type EspnMatch = {
  id: string;
  link: string;
  utcTime: string;
  status: "scheduled" | "live" | "finished" | "postponed";
  // Live clock ("41'") while live, otherwise ESPN's short status ("FT", "Postponed").
  detail: string;
  home: EspnTeam;
  away: EspnTeam;
  // A women's competition: ESPN leaves the "(W)" off team names there, FotMob does not.
  womens: boolean;
};

export type EspnMatchDayLeague = {
  slug: string;
  name: string;
  fotmobLeagueId?: number;
  matches: EspnMatch[];
};

export type EspnMatchDay = {
  leagues: EspnMatchDayLeague[];
  fetchedAt: number;
};
