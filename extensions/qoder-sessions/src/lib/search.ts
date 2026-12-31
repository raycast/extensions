import { getCliTranscript, listCliSessions, searchCliSessions } from "./cli";
import {
  getDesktopTranscript,
  listDesktopSessions,
  searchDesktopSessions,
} from "./desktop";
import { listIdeSessions, searchIdeSessions } from "./ide";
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

export async function loadSessions(
  query: string,
  options: LoadOptions,
): Promise<SessionItem[]> {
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
  const [cli, desktop, ide] = await Promise.all([
    (effectiveQuery
      ? searchCliSessions(effectiveQuery, options)
      : listCliSessions(options)
    ).catch(() => []),
    (effectiveQuery
      ? searchDesktopSessions(effectiveQuery)
      : listDesktopSessions()
    ).catch(() => []),
    (effectiveQuery
      ? searchIdeSessions(effectiveQuery)
      : listIdeSessions()
    ).catch(() => []),
  ]);

  const local = mergeLocal(cli, desktop);
  const ideIds = new Set(ide.map((i) => i.id));
  const merged = new Map<string, SessionItem>();
  for (const [key, item] of local) {
    if (!ideIds.has(item.id)) merged.set(key, item);
  }
  for (const item of ide) {
    const localTwin = local.get(item.id);
    merged.set(`ide:${item.id}`, {
      ...item,
      ...(localTwin?.transcriptPath
        ? { transcriptPath: localTwin.transcriptPath }
        : {}),
      ...(localTwin?.lastPrompt ? { lastPrompt: localTwin.lastPrompt } : {}),
      sources: ["ide"],
    });
  }

  return [...merged.values()]
    .filter((item) => !sourceFilter || originKind(item) === sourceFilter)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 300);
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
