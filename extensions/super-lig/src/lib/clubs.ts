import { Club } from "../types";
import { RawTeam } from "../api/espn";

// ESPN spells most Turkish club names without their Turkish letters ("Besiktas", "Genclerbirli"). These are the names
// the clubs go by, keyed by ESPN team id, which stays the same from season to season. A club missing here, such as one
// newly promoted, keeps ESPN's name.
const CLUB_NAMES: Record<string, { name: string; shortName: string }> = {
  "20765": { name: "Adana Demirspor", shortName: "Adana Demirspor" },
  "9078": { name: "Alanyaspor", shortName: "Alanyaspor" },
  "132335": { name: "Amed SFK", shortName: "Amedspor" },
  "3794": { name: "Antalyaspor", shortName: "Antalyaspor" },
  "1895": { name: "Beşiktaş", shortName: "Beşiktaş" },
  "22321": { name: "Bodrum FK", shortName: "Bodrum" },
  "7656": { name: "Çaykur Rizespor", shortName: "Rizespor" },
  "132334": { name: "Çorum FK", shortName: "Çorum" },
  "19267": { name: "Erzurumspor FK", shortName: "Erzurumspor" },
  "20729": { name: "Eyüpspor", shortName: "Eyüpspor" },
  "20736": { name: "Fatih Karagümrük", shortName: "Karagümrük" },
  "436": { name: "Fenerbahçe", shortName: "Fenerbahçe" },
  "432": { name: "Galatasaray", shortName: "Galatasaray" },
  "20070": { name: "Gaziantep FK", shortName: "Gaziantep" },
  "996": { name: "Gençlerbirliği", shortName: "Gençlerbirliği" },
  "789": { name: "Göztepe", shortName: "Göztepe" },
  "20737": { name: "Hatayspor", shortName: "Hatayspor" },
  "7914": { name: "İstanbul Başakşehir", shortName: "Başakşehir" },
  "6870": { name: "Kasımpaşa", shortName: "Kasımpaşa" },
  "3643": { name: "Kayserispor", shortName: "Kayserispor" },
  "995": { name: "Kocaelispor", shortName: "Kocaelispor" },
  "7648": { name: "Konyaspor", shortName: "Konyaspor" },
  "11429": { name: "Samsunspor", shortName: "Samsunspor" },
  "3691": { name: "Sivasspor", shortName: "Sivasspor" },
  "997": { name: "Trabzonspor", shortName: "Trabzonspor" },
};

const CLUB_ABBREVIATIONS: Record<string, string> = { "997": "TS", "7914": "IBFK", "132335": "AMD" };

const logoOf = (team: RawTeam) =>
  team.logos?.find((logo) => logo.rel?.includes("default"))?.href ??
  team.logos?.[0]?.href ??
  team.logo ??
  `https://a.espncdn.com/i/teamlogos/soccer/500/${team.id}.png`;

// Black and white are ESPN's placeholders for clubs it has no color for.
const colorOf = (team: RawTeam) => {
  const color = team.color?.toLowerCase();

  return color && color !== "000000" && color !== "ffffff" ? color : undefined;
};

export const toClub = (team: RawTeam): Club => {
  const known = CLUB_NAMES[team.id];

  return {
    id: team.id,
    name: known?.name ?? team.displayName,
    shortName: known?.shortName ?? team.shortDisplayName ?? team.displayName,
    abbreviation: CLUB_ABBREVIATIONS[team.id] ?? team.abbreviation ?? team.displayName.slice(0, 3).toUpperCase(),
    logo: logoOf(team),
    color: colorOf(team),
  };
};

/** The page of the club on ESPN. */
export const clubUrl = (club: Club) => `https://www.espn.com/soccer/club/_/id/${club.id}`;
