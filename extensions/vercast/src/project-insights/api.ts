import { Cache, getPreferenceValues } from "@raycast/api";
import { createHash } from "node:crypto";
import { parseVercelResponse, getFetchProjectsURL } from "../vercel";
import type { ProjectSelection } from "./types";

const cache = new Cache({ namespace: "project-insights-v1" });
const pending = new Map<string, Promise<unknown>>();
export function credentialKey() {
  const token = getPreferenceValues<Preferences>().accessToken;
  if (!token?.trim()) throw new Error("Add a Vercel access token in extension preferences");
  return createHash("sha256").update(token).digest("hex");
}
export async function request<T>(path: string | URL, body?: unknown): Promise<T> {
  const token = getPreferenceValues<Preferences>().accessToken;
  if (!token?.trim()) throw new Error("Add a Vercel access token in extension preferences");
  const response = await fetch(new URL(path, "https://api.vercel.com/"), {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  try {
    return await parseVercelResponse<T>(response);
  } catch (error) {
    if (response.status === 401) throw new Error("Vercel rejected the access token; update extension preferences");
    if (response.status === 403)
      throw new Error("Access denied: check token scope, product enablement, and plan access");
    if (response.status === 429) throw new Error("Vercel query limit reached; wait before refreshing");
    throw new Error(`Vercel API (${response.status}): ${error instanceof Error ? error.message : response.statusText}`);
  }
}
export async function cached<T>(
  feature: string,
  selection: ProjectSelection,
  load: () => Promise<T>,
  force = false,
  ttl = 15 * 60_000,
): Promise<T> {
  const key = `${credentialKey()}:${feature}:${selection.ownerId}:${selection.projectId}:${selection.period}`;
  if (force) cache.remove(key);
  if (!force) {
    try {
      const raw = cache.get(key);
      if (raw) {
        const saved = JSON.parse(raw) as { expires: number; value: T };
        if (saved.expires > Date.now()) return saved.value;
      }
    } catch {
      /* Discard invalid cache entries. */
    }
  }
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  const promise = load()
    .then((value) => {
      cache.set(key, JSON.stringify({ expires: Date.now() + ttl, value }));
      return value;
    })
    .finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}
export type InsightProject = { id: string; name: string; framework?: string | null; accountId: string };
export async function listProjects(teamId?: string): Promise<InsightProject[]> {
  const url = new URL(getFetchProjectsURL(teamId, 100));
  if (!teamId) url.searchParams.delete("teamId");
  const projects: InsightProject[] = [];
  const cursors = new Set<number>();
  for (let page = 0; page < 100; page++) {
    const result = await request<{ projects: InsightProject[]; pagination?: { next?: number | null } }>(url);
    if (!Array.isArray(result.projects)) throw new Error("Vercel returned an invalid project list");
    projects.push(...result.projects);
    const next = result.pagination?.next;
    if (!next) return projects;
    if (cursors.has(next)) throw new Error("Vercel repeated a project pagination cursor");
    cursors.add(next);
    url.searchParams.set("until", String(next));
  }
  throw new Error("Too many projects to load completely");
}
