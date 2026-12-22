export const TONES = ["warm", "playful", "sincere"] as const;
export type Tone = (typeof TONES)[number];

/** Who a line is safe to send to. `work` lines are also fine for friends; `close` lines assume shared history. */
export const SETTINGS = ["work", "anyone", "close"] as const;
export type Setting = (typeof SETTINGS)[number];

export interface Compliment {
  id: string;
  text: string;
  tone: Tone;
  setting: Setting;
}

export const OCCASIONS = ["thanks", "recognition", "encouragement", "welcome", "farewell", "repair"] as const;
export type OccasionId = (typeof OCCASIONS)[number];

export function isOccasionId(value: unknown): value is OccasionId {
  return typeof value === "string" && (OCCASIONS as readonly string[]).includes(value);
}

export interface Slot {
  /** Key referenced as `{key}` in template text. Shared across templates of one occasion. */
  key: string;
  label: string;
  placeholder: string;
  /** Words the templates put in front of this slot, dropped when an answer repeats them. Lowercase, longest first. */
  repeats?: string[];
  /** Optional slots may only appear inside `[ ... ]` segments, which drop out when the slot is empty. */
  optional?: boolean;
}

export interface Occasion {
  id: OccasionId;
  title: string;
  /** One line shown under the dropdown: when to use this occasion. */
  hint: string;
  slots: Slot[];
}

export interface Template {
  id: string;
  occasion: OccasionId;
  /** e.g. "Thanks for {did}.[ Because of you, {result}.]" */
  text: string;
}

export const PROMPT_KINDS = ["person", "experience"] as const;
export type PromptKind = (typeof PROMPT_KINDS)[number];

export interface Prompt {
  id: string;
  kind: PromptKind;
  /** The reflection question. */
  text: string;
  /** One or two sentences that help you find an answer. */
  context: string;
  /** 0–3 sample answers, written as the reflecting person would jot them down. */
  examples: string[];
}
