import type { Field } from "./core";

export interface Tool {
  name: string;
  title: string;
  summary: string;
  /** Works without an account. */
  open: boolean;
  description: string;
  inputSchema: { properties?: Record<string, Field>; required?: string[] };
}

export interface Attorney {
  name: string;
  titles?: string;
  firm?: string;
  city?: string;
  /** True only for members whose identity IPRwise has checked. */
  verified?: boolean;
  profileUrl?: string;
}

export interface Attorneys {
  type: "attorneys";
  country: string;
  iso: string;
  items: Attorney[];
  directoryUrl?: string;
}

/** What runTool gives. Only the attorneys are read field by field, answerText turns every answer into text. */
export type Answer = Attorneys | { type: "country" | "deadline" | "refusal" | "fees" | "nice2027" | "madrid" | "tool" };

export const SITE: string;
export const TOOLS: Tool[];
/** The tools with a public lookup, by name. */
export const OPEN: Record<string, object>;
/** The key is missing or was not accepted. */
export class KeyNeeded extends Error {}
/** Number of tools the key opens. Throws KeyNeeded for a wrong key, another error when it could not be checked. */
export function checkKey(key: string, fetchImpl?: typeof fetch): Promise<number>;
export function runTool(
  name: string,
  input: object,
  options?: { key?: string; fetchImpl?: typeof fetch },
): Promise<Answer>;
