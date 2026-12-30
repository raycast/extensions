/** Asks File Squeezery's public, read-only server. Only words and numbers are sent, never a file. */
const ENDPOINT = "https://filesqueezery.com/mcp";

export interface FormName {
  id: string;
  name: string;
}
export interface Upload {
  name: string;
  rule: string;
  note?: string;
  taken_live?: boolean;
}
export interface Requirements extends FormName {
  uploads: Upload[];
  source: string;
  last_checked: string;
  free_resizer: string;
}
export interface FileFacts {
  size_kb: number;
  format?: string;
  width?: number;
  height?: number;
}
export type Verdict = "fits" | "does_not_fit" | "check_source";
export interface CheckResult {
  form: string;
  upload: string;
  rule: string;
  result: Verdict;
  checks: { check: string; result: Verdict; detail: string }[];
  source: string;
  last_checked: string;
  free_resizer?: string;
}
export interface PlatformLimit {
  platform: string;
  limits: string[];
  source: string;
  last_checked: string;
  free_tools: string[];
}
export interface FileTool {
  name: string;
  what_it_does: string;
  url: string;
  price: string;
}

async function ask<T>(tool: string, args: Record<string, unknown>): Promise<T> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`File Squeezery answered ${response.status}. Try again in a minute.`);
  const { result, error } = (await response.json()) as {
    result?: { isError?: boolean; structuredContent?: T; content?: { text?: string }[] };
    error?: { message: string };
  };
  if (!result || result.isError || !result.structuredContent) {
    throw new Error(error?.message ?? result?.content?.[0]?.text ?? "Unexpected answer from File Squeezery.");
  }
  return result.structuredContent;
}

/** A search that matches nothing returns the full list of what is covered. */
const EVERYTHING = "*";

export const listForms = async () =>
  (await ask<{ covered: FormName[] }>("find_requirements", { query: EVERYTHING })).covered;
export const searchForms = async (query: string) =>
  (await ask<{ results: FormName[] }>("find_requirements", { query })).results;
export const getRequirements = (id: string) => ask<Requirements>("get_requirements", { id });
export const checkFile = (id: string, upload: string, facts: FileFacts) =>
  ask<CheckResult>("check_file", { id, upload, ...facts });

export async function listLimits(): Promise<PlatformLimit[]> {
  const { covered } = await ask<{ covered: string[] }>("get_platform_limit", { platform: EVERYTHING });
  const settled = await Promise.allSettled(
    covered.map((platform) => ask<PlatformLimit>("get_platform_limit", { platform })),
  );
  const limits = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!limits.length && settled.length) throw (settled[0] as PromiseRejectedResult).reason;
  return limits;
}

/** Free tools only: Raycast extensions may not advertise paid products. */
export const findTools = async (query: string) =>
  (await ask<{ results: FileTool[] }>("find_tool", { query })).results.filter((t) => t.price.startsWith("Free"));

/** Every typed word starts a word in the name, so "ib" finds IBPS while the person is still typing. */
export function startsWithWords(name: string, typed: string): boolean {
  const words = name.toLowerCase().split(/[^a-z0-9-]+/);
  return typed
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => words.some((word) => word.startsWith(part)));
}
