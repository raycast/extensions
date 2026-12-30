import { CommandDefinition } from "./types";

export interface CommandUsageEntry {
  count: number;
  lastUsedAt: number;
}

export type CommandUsageMap = Record<string, CommandUsageEntry>;

export const MAX_RECENT_COMMANDS = 10;

const MS_PER_HOUR = 3_600_000;

export function computeFrequencyScore(entry: CommandUsageEntry, nowMs: number): number {
  const ageHours = Math.max(0, nowMs - entry.lastUsedAt) / MS_PER_HOUR;
  const decay = 1 / (1 + ageHours / 24);
  const recentBoost = ageHours < 1 ? 1 / (1 + ageHours) : 0;
  return entry.count * decay + recentBoost;
}

export function rankRecentCommands(
  commands: readonly CommandDefinition[],
  usage: CommandUsageMap,
  limit = MAX_RECENT_COMMANDS,
  nowMs = Date.now(),
): CommandDefinition[] {
  if (limit <= 0) {
    return [];
  }

  return commands
    .filter((cmd) => {
      const entry = usage[cmd.id];
      return entry !== undefined && Number.isFinite(entry.count) && entry.count > 0;
    })
    .map((cmd) => {
      const entry = usage[cmd.id];
      return {
        cmd,
        score: computeFrequencyScore(entry, nowMs),
        lastUsedAt: entry.lastUsedAt,
        count: entry.count,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      if (b.lastUsedAt !== a.lastUsedAt) {
        return b.lastUsedAt - a.lastUsedAt;
      }
      return b.count - a.count;
    })
    .slice(0, limit)
    .map((item) => item.cmd);
}
