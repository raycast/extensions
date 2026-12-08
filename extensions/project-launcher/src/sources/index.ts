import type { Application, Color } from "@raycast/api";
import { cursorSource } from "./cursor";
import { filesystemSource } from "./filesystem";
import { vscodeSource } from "./vscode";
import { vscodiumSource } from "./vscodium";
import { wincSource } from "./winc";
import { windsurfSource } from "./windsurf";
import type { SourceDefinition } from "./types";

/**
 * Every data source, in badge order. This list is the only place a new source
 * has to be registered: order decides badge precedence, `id` becomes part of
 * `SourceId`, labels and colours are read from the definitions themselves.
 */
export const SOURCES = [
  vscodeSource,
  cursorSource,
  windsurfSource,
  vscodiumSource,
  wincSource,
  filesystemSource,
] as const;

/** Union of every registered source id, derived so it never drifts. */
export type SourceId = (typeof SOURCES)[number]["id"];

/** Order used when a project comes from more than one source. */
export const SOURCE_ORDER: SourceId[] = SOURCES.map((source) => source.id);

export const SOURCE_LABELS = Object.fromEntries(SOURCES.map((source) => [source.id, source.label] as const)) as Record<
  SourceId,
  string
>;

export const SOURCE_COLORS = Object.fromEntries(SOURCES.map((source) => [source.id, source.color] as const)) as Record<
  SourceId,
  Color
>;

/** Bundled badge icons, for the sources that ship one. */
export const SOURCE_ICONS: Partial<Record<SourceId, string>> = Object.fromEntries(
  SOURCES.flatMap((source) => (source.icon ? [[source.id, source.icon] as const] : [])),
);

export function sourceById(id: string): SourceDefinition | undefined {
  return SOURCES.find((source) => source.id === id);
}

/**
 * Source an application belongs to. Remote workspaces can only be reopened
 * through the URL scheme of the editor that knows the remote host, so the
 * action target has to be mapped back to a registered build.
 *
 * Bundle IDs are the reliable signal on macOS; Windows reports the display name
 * ("Visual Studio Code") or the executable ("Code.exe"), which is why every
 * source also declares aliases.
 */
export function sourceForApplication(application?: Application): SourceDefinition | undefined {
  if (!application) {
    return undefined;
  }

  for (const source of SOURCES) {
    if (source.app?.bundleId && source.app.bundleId === application.bundleId) {
      return source;
    }
  }

  const haystack = normalizeApplicationName(`${application.name ?? ""} ${application.path ?? ""}`);

  for (const source of SOURCES) {
    const app = source.app;
    if (!app) {
      continue;
    }

    const candidates = [app.name, ...(app.aliases ?? [])];
    if (candidates.some((candidate) => matchesApplicationName(haystack, candidate))) {
      return source;
    }
  }

  return undefined;
}

/** Lowercase, alphanumerics only: `Visual Studio Code` and `VisualStudioCode` match. */
function normalizeApplicationName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function matchesApplicationName(haystack: string, candidate: string): boolean {
  const needle = normalizeApplicationName(candidate);
  return needle.length > 0 && haystack.includes(needle);
}
