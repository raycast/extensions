import { compliments } from "../data/compliments.schema";
import type { Compliment, Setting, Tone } from "../types";

export type Audience = "work" | "general" | "all";
export type ToneFilter = Tone | "any";

export interface ComplimentItem extends Compliment {
  custom: boolean;
}

const library: ComplimentItem[] = compliments.map((c) => ({ ...c, custom: false }));

/** The user's own compliments, then the ones that ship with the extension. */
export function libraryWith(custom: readonly Compliment[]): ComplimentItem[] {
  return [...custom.map((c) => ({ ...c, custom: true })), ...library];
}

const SETTINGS_FOR: Record<Audience, readonly Setting[]> = {
  work: ["work"],
  general: ["work", "anyone"],
  all: ["work", "anyone", "close"],
};

export function isAudience(value: unknown): value is Audience {
  return value === "work" || value === "general" || value === "all";
}

/**
 * Everything eligible for a random pick: minus hidden lines, narrowed to the audience and tone. The audience holds
 * for the user's own lines too, because Quick Compliment sends without a preview.
 */
export function eligible(
  items: readonly ComplimentItem[],
  { audience, tone, hidden }: { audience: Audience; tone: ToneFilter; hidden: readonly string[] },
): ComplimentItem[] {
  const hiddenSet = new Set(hidden);
  const settings = SETTINGS_FOR[audience];
  return items.filter(
    (c) => !hiddenSet.has(c.id) && settings.includes(c.setting) && (tone === "any" || c.tone === tone),
  );
}

export const TONE_LABEL: Record<Tone, string> = { warm: "Warm", playful: "Playful", sincere: "Sincere" };
export const SETTING_LABEL: Record<Setting, string> = { work: "Work", anyone: "General", close: "Close" };

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
