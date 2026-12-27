import type { Answer } from "./client";

/** One field of a tool as the server describes it (JSON Schema). */
export interface Field {
  type: "string" | "integer" | "number" | "boolean" | "array" | "object";
  description?: string;
  enum?: string[];
  items?: Field;
  properties?: Record<string, Field>;
}

export const NOTE: string;
/** The answer as plain text. The clock of the computer decides which days are called passed. */
export function answerText(answer: Answer): string;
export function registerText(text: string): string;
export function toMarkdown(text: string): string;
export function niceTerm(term: object): string;
export function splitTerms(text: string): { term: string; start: number; end: number }[];
/** The calendar day of `now` where the user is, as YYYY-MM-DD. */
export function localToday(now?: Date): string;
/** How a field is typed, for a placeholder. Empty when there is nothing to say. */
export function fieldHint(name: string, field: Field): string;
/** Typed text to the value the tool expects, undefined when empty. Throws a message for the person. */
export function readField(name: string, field: Field, typed: unknown): unknown;
