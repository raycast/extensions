import type { Compliment, Setting, Tone } from "../types";

export type Audience = "work" | "general" | "all";
export type ToneFilter = Tone | "any";

/** A library or user-written compliment, as the UI sees it. */
export interface ComplimentItem extends Compliment {
  custom: boolean;
}

export const SETTINGS_FOR: Record<Audience, readonly Setting[]> = {
  work: ["work"],
  general: ["work", "anyone"],
  all: ["work", "anyone", "close"],
};

export function isAudience(value: unknown): value is Audience {
  return value === "work" || value === "general" || value === "all";
}

/**
 * Everything eligible for a random pick: library plus the user's own lines, minus hidden ones,
 * narrowed to the audience and tone. The user's own lines ignore the audience; they wrote them for a reason.
 */
export function eligible(
  items: readonly ComplimentItem[],
  { audience, tone, hidden }: { audience: Audience; tone: ToneFilter; hidden: readonly string[] },
): ComplimentItem[] {
  const hiddenSet = new Set(hidden);
  const settings = SETTINGS_FOR[audience];
  return items.filter(
    (c) => !hiddenSet.has(c.id) && (c.custom || settings.includes(c.setting)) && (tone === "any" || c.tone === tone),
  );
}

export const TONE_LABEL: Record<Tone, string> = { warm: "Warm", playful: "Playful", sincere: "Sincere" };
export const SETTING_LABEL: Record<Setting, string> = { work: "Work", anyone: "General", close: "Close" };

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
