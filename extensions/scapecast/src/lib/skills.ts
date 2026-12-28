import { capitalize } from "./format";

const WIKI_IMAGES = "https://oldschool.runescape.wiki/images";
const MAX_XP = 200_000_000;

// XP_TABLE[level] is the XP needed for that level.
const XP_TABLE = [0, 0];
for (let level = 1, points = 0; level < 99; level++) {
  points += Math.floor(level + 300 * Math.pow(2, level / 7));
  XP_TABLE.push(Math.floor(points / 4));
}

export function levelProgress(level: number, xp: number) {
  const [target, start, end] =
    level >= 99 ? ["200M XP", XP_TABLE[99], MAX_XP] : [`Level ${level + 1}`, XP_TABLE[level], XP_TABLE[level + 1]];
  return {
    target,
    remaining: Math.max(0, end - xp),
    fraction: Math.max(0, Math.min(1, (xp - start) / (end - start))),
  };
}

export function progressBar(fraction: number, width = 20): string {
  const filled = Math.round(fraction * width);
  return "▰".repeat(filled) + "▱".repeat(width - filled);
}

export function skillName(metric: string): string {
  return metric === "runecrafting" ? "Runecraft" : capitalize(metric);
}

export function skillIconUrl(metric: string): string {
  return `${WIKI_IMAGES}/${metric === "overall" ? "Stats" : skillName(metric)}_icon.png`;
}

export const COMBAT_ICON_URL = `${WIKI_IMAGES}/Combat_icon.png`;

export function accountBadgeUrl(type: string): string | undefined {
  const badge = { ironman: "Ironman", hardcore: "Hardcore_ironman", ultimate: "Ultimate_ironman" }[type];
  return badge && `${WIKI_IMAGES}/${badge}_chat_badge.png`;
}

// Wise Old Man's copies of the in-game hiscore icons, MIT licensed: https://github.com/wise-old-man/wise-old-man
export function metricIconUrl(metric: string): string {
  return `https://wiseoldman.net/img/metrics/${metric}.png`;
}

const METRIC_NAMES: Record<string, string> = {
  chambers_of_xeric_challenge_mode: "Chambers of Xeric (CM)",
  theatre_of_blood_hard_mode: "Theatre of Blood (HM)",
  tombs_of_amascut_expert: "Tombs of Amascut (Expert)",
  kreearra: "Kree'arra",
  kril_tsutsaroth: "K'ril Tsutsaroth",
  vetion: "Vet'ion",
  calvarion: "Calvar'ion",
  tztok_jad: "TzTok-Jad",
  tzkal_zuk: "TzKal-Zuk",
  phosanis_nightmare: "Phosani's Nightmare",
  clue_scrolls_all: "Clue Scrolls (All)",
  clue_scrolls_beginner: "Clue Scrolls (Beginner)",
  clue_scrolls_easy: "Clue Scrolls (Easy)",
  clue_scrolls_medium: "Clue Scrolls (Medium)",
  clue_scrolls_hard: "Clue Scrolls (Hard)",
  clue_scrolls_elite: "Clue Scrolls (Elite)",
  clue_scrolls_master: "Clue Scrolls (Master)",
  bounty_hunter_hunter: "Bounty Hunter (Hunter)",
  bounty_hunter_rogue: "Bounty Hunter (Rogue)",
  pvp_arena: "PvP Arena",
};

export function metricName(metric: string): string {
  return (
    METRIC_NAMES[metric] ??
    metric
      .split("_")
      .map((word, i) => (i > 0 && ["of", "the", "and"].includes(word) ? word : capitalize(word)))
      .join(" ")
  );
}
