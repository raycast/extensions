import { Cache, getPreferenceValues, Icon, Image } from "@raycast/api";

// The team picked with the Switch Team command. It lives in its own cache, so other cached data can't push it out,
// and it's read synchronously, so every command, widget and AI tool can use it for each request.
// A Cache reads what's on disk once, when it's created. A widget can stay running long after it started, so a new
// one is opened for every read. Otherwise the widget would never see a team picked later in the command.
function openCache() {
  return new Cache({ namespace: "team" });
}
const KEY = "selected-team";

export interface TeamSelection {
  // Empty for all teams
  id: string;
  name: string;
}

export function getTeamSelection(): TeamSelection | undefined {
  try {
    const stored = JSON.parse(openCache().get(KEY) ?? "null");
    if (typeof stored?.id === "string") return { id: stored.id, name: String(stored.name ?? "") };
  } catch {
    // Anything unreadable counts as no choice
  }

  return undefined;
}

export function setTeamSelection(team: TeamSelection) {
  openCache().set(KEY, JSON.stringify(team));
}

// The team every request is limited to, or an empty string for all teams.
// A choice made with Switch Team wins over the Team ID preference.
export function getTeamId() {
  const selection = getTeamSelection();
  if (selection) return selection.id;

  return getPreferenceValues<Preferences>().teamId?.trim() ?? "";
}

// Whether items come from more than one team, which is when it's worth saying which team each belongs to
export function hasSeveralTeams(items: { attributes: { team_id?: string; team_name?: string | null } }[]) {
  return new Set(items.map((item) => item.attributes.team_id ?? item.attributes.team_name)).size > 1;
}

// The team's logo when it has one, and a generic icon when it doesn't or the logo fails to load
export function getTeamIcon(logoUrl: string | null | undefined): Image.ImageLike {
  return logoUrl ? { source: logoUrl, fallback: Icon.TwoPeople, mask: Image.Mask.RoundedRectangle } : Icon.TwoPeople;
}
