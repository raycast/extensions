import { Cache } from "@raycast/api";
import { apiFetch, cachedJson, MINUTE, writeCache } from "./http";

// https://docs.wiseoldman.net/api
const WOM_API = "https://api.wiseoldman.net/v2";

const womCache = new Cache({ namespace: "wom", capacity: 5 * 1024 * 1024 });

// The hiscores report -1 for values they don't list.
export type SkillValue = { metric: string; experience: number; rank: number; level: number; ehp: number };
export type BossValue = { metric: string; kills: number; rank: number; ehb: number };
export type ActivityValue = { metric: string; score: number; rank: number };

export type Player = {
  username: string;
  displayName: string;
  type: "unknown" | "regular" | "ironman" | "hardcore" | "ultimate";
  build: "main" | "f2p" | "lvl3" | "zerker" | "def1" | "hp10" | "f2p_lvl3";
  status: "active" | "unranked" | "flagged" | "archived" | "banned";
  ehp: number;
  ehb: number;
  ttm: number;
  registeredAt: string;
  updatedAt: string | null;
  combatLevel: number;
  latestSnapshot: {
    data: {
      skills: Record<string, SkillValue>;
      bosses: Record<string, BossValue>;
      activities: Record<string, ActivityValue>;
      computed: Record<string, { metric: string; value: number; rank: number }>;
    };
  } | null;
};

export type Delta = { gained: number; start: number; end: number };

export type PlayerGains = {
  skills: Record<string, { metric: string; experience: Delta; level: Delta; rank: Delta }>;
  bosses: Record<string, { metric: string; kills: Delta; rank: Delta }>;
  activities: Record<string, { metric: string; score: Delta; rank: Delta }>;
};

export function getPlayer(username: string, force = false): Promise<Player> {
  return cachedJson(playerKey(username), playerUrl(username), { ttl: 10 * MINUTE, force, cache: womCache });
}

export async function getWeeklyGains(username: string, force = false): Promise<PlayerGains> {
  const response = await cachedJson<{ data: PlayerGains }>(
    `gains:${normalize(username)}:week`,
    `${playerUrl(username)}/gained?period=week`,
    { ttl: 10 * MINUTE, force, cache: womCache },
  );
  return response.data;
}

// Wise Old Man asks clients not to do this often, so it's only called when the user asks for it.
export async function updatePlayer(username: string): Promise<Player> {
  const player = (await (await apiFetch(playerUrl(username), "POST")).json()) as Player;
  writeCache(playerKey(username), player, womCache);
  return player;
}

export function weeklySummary(gains: PlayerGains | undefined) {
  const skills = Object.values(gains?.skills ?? {}).filter((s) => s.metric !== "overall");
  return {
    xp: gains?.skills.overall?.experience.gained ?? 0,
    levels: gains?.skills.overall?.level.gained ?? 0,
    bossKills: Object.values(gains?.bosses ?? {}).reduce((sum, b) => sum + Math.max(0, b.kills.gained), 0),
    topSkills: skills.filter((s) => s.experience.gained > 0).sort((a, b) => b.experience.gained - a.experience.gained),
  };
}

export function playerProfileUrl(username: string): string {
  return `https://wiseoldman.net/players/${encodeURIComponent(normalize(username))}`;
}

function playerUrl(username: string): string {
  return `${WOM_API}/players/${encodeURIComponent(normalize(username))}`;
}

function playerKey(username: string): string {
  return `player:${normalize(username)}`;
}

function normalize(username: string): string {
  return username.trim().toLowerCase();
}
