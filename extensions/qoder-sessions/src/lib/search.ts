import { existsSync } from "node:fs";
import { getCliTranscript, listCliSessions, searchCliSessions } from "./cli";
import {
  getDesktopTranscript,
  listDesktopSessions,
  searchDesktopSessions,
} from "./desktop";
import { listIdeSessions, searchIdeSessions } from "./ide";
import { DESKTOP_DB, IDE_DB } from "./paths";
import type { LoadOptions, SessionItem } from "./types";

function mergeLocal(
  cli: SessionItem[],
  desktop: SessionItem[],
): Map<string, SessionItem> {
  const byId = new Map<string, SessionItem>();

  for (const item of cli)
    byId.set(item.id, { ...item, source: "cli", sources: ["cli"] });

  for (const item of desktop) {
    const existing = byId.get(item.id);
    if (existing) {
      byId.set(item.id, {
        ...existing,
        ...item,
        transcriptPath: existing.transcriptPath,
        lastPrompt: existing.lastPrompt || item.lastPrompt,
        resumable: Boolean(existing.transcriptPath),
        source: "desktop",
        sources: ["desktop"],
      });
    } else {
      byId.set(item.id, {
        ...item,
        source: "desktop",
        sources: ["desktop"],
        resumable: false,
      });
    }
  }

  return byId;
}

interface SourceResult<T> {
  data: T;
  error?: string;
}

async function settleSource<T>(
  label: string,
  run: () => Promise<T[]>,
): Promise<SourceResult<T[]>> {
  try {
    return { data: await run() };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { data: [], error: `${label}: ${msg}` };
  }
}

export interface LoadResult {
  items: SessionItem[];
  errors: string[];
}

export async function loadSessions(
  query: string,
  options: LoadOptions,
): Promise<LoadResult> {
  const q = query.trim();
  const sourceFilter: OriginKind | undefined =
    q.toLowerCase() === "qoderide"
      ? "qoderide"
      : q.toLowerCase() === "qodercli"
        ? "qodercli"
        : q.toLowerCase() === "qoder"
          ? "qoder"
          : undefined;
  const effectiveQuery = sourceFilter ? "" : q;

  const hasDesktopDb = existsSync(DESKTOP_DB);
  const hasIdeDb = existsSync(IDE_DB);

  const [cliHit, desktopHit, ideHit] = await Promise.all([
    settleSource("Qoder CLI", () =>
      effectiveQuery
        ? searchCliSessions(effectiveQuery, options)
        : listCliSessions(options),
    ),
    hasDesktopDb
      ? settleSource("Qoder App", () =>
          effectiveQuery
            ? searchDesktopSessions(effectiveQuery)
            : listDesktopSessions(),
        )
      : Promise.resolve<SourceResult<SessionItem[]>>({ data: [] }),
    hasIdeDb
      ? settleSource("Qoder IDE", () =>
          effectiveQuery
            ? searchIdeSessions(effectiveQuery)
            : listIdeSessions(),
        )
      : Promise.resolve<SourceResult<SessionItem[]>>({ data: [] }),
  ]);

  const errors = [cliHit.error, desktopHit.error, ideHit.error].filter(
    (e): e is string => Boolean(e),
  );

  // Cross-source merge must use full metadata so a match in only one store keeps
  // both the origin label and the sibling transcript/resume capability.
  let allLocal = mergeLocal(cliHit.data, desktopHit.data);
  if (effectiveQuery) {
    const [cliAll, desktopAll] = await Promise.all([
      settleSource("Qoder CLI", () => listCliSessions(options)),
      hasDesktopDb
        ? settleSource("Qoder App", () => listDesktopSessions())
        : Promise.resolve<SourceResult<SessionItem[]>>({ data: [] }),
    ]);
    for (const e of [cliAll.error, desktopAll.error]) {
      if (e && !errors.includes(e)) errors.push(e);
    }
    allLocal = mergeLocal(cliAll.data, desktopAll.data);
  }

  const matchedLocalIds = new Set<string>();
  const snippetsById = new Map<string, string>();
  for (const item of cliHit.data) {
    matchedLocalIds.add(item.id);
    if (item.snippet) snippetsById.set(item.id, item.snippet);
  }
  for (const item of desktopHit.data) {
    matchedLocalIds.add(item.id);
    if (item.snippet) snippetsById.set(item.id, item.snippet);
  }

  const ideIds = new Set(ideHit.data.map((i) => i.id));
  const merged = new Map<string, SessionItem>();

  for (const [key, item] of allLocal) {
    if (ideIds.has(item.id)) continue;
    if (effectiveQuery && !matchedLocalIds.has(item.id)) continue;
    const snippet = snippetsById.get(item.id);
    merged.set(key, snippet ? { ...item, snippet } : item);
  }
  for (const item of ideHit.data) {
    const localTwin = allLocal.get(item.id);
    merged.set(`ide:${item.id}`, {
      ...item,
      ...(localTwin?.transcriptPath
        ? { transcriptPath: localTwin.transcriptPath }
        : {}),
      ...(localTwin?.lastPrompt ? { lastPrompt: localTwin.lastPrompt } : {}),
      sources: ["ide"],
    });
  }

  const items = [...merged.values()]
    .filter((item) => !sourceFilter || originKind(item) === sourceFilter)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 300);

  return { items, errors };
}

export async function getTranscript(item: SessionItem): Promise<string | null> {
  if (item.transcriptPath) {
    return getCliTranscript(item.transcriptPath, item.title);
  }
  if (item.desktopId) {
    return getDesktopTranscript(item.desktopId, item.title);
  }
  return null;
}

export type OriginKind = "qoder" | "qoderide" | "qodercli";

export function originKind(item: SessionItem): OriginKind {
  if (item.ide || item.sources.includes("ide")) return "qoderide";
  if (item.desktopId) return "qoder";
  return "qodercli";
}

export function sourceLabel(item: SessionItem): string {
  const kind = originKind(item);
  if (kind === "qoderide") return "Qoder IDE";
  if (kind === "qoder") return "Qoder";
  return "qodercli";
}
