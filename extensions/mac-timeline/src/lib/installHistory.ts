import { parse } from "plist";
import { eventId, Kind, TimelineEvent } from "./events";

const SECURITY_NAMES = /xprotect|\bMRT|gatekeeper|security (update|response)|background security/i;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** "Tool 2.1" with version "2.1" is "Tool". Only the exact version at the end, after a space, is removed. */
function withoutVersion(name: string, version: string | undefined): string {
  if (!version || !name.endsWith(` ${version}`)) return name;
  return name.slice(0, -version.length).trimEnd();
}

/** One package ID says what a record is about. Several do so only together with the recorded name. */
function compareKey(ids: string[], name: string | undefined, kind: Kind): string | undefined {
  if (ids.length === 1) return JSON.stringify(ids);
  // Encoded, so that no ID or name can run into another. A missing name is not replaced by an ID.
  return ids.length > 1 && name && kind === "package" ? JSON.stringify([ids, name]) : undefined;
}

/** Reads InstallHistory.plist in XML form. Entries without a usable date or name are counted, not guessed. */
export function parseInstallHistory(xml: string): { events: TimelineEvent[]; skipped: number } {
  const root = parse(xml) as unknown;
  if (!Array.isArray(root)) throw new Error("Install history is not a list");

  const events: TimelineEvent[] = [];
  let skipped = 0;
  for (const entry of root as Record<string, unknown>[]) {
    const date = entry?.date;
    const ids = Array.isArray(entry?.packageIdentifiers)
      ? [...new Set(entry.packageIdentifiers.map(text).filter((id): id is string => id !== undefined))].sort()
      : [];
    const displayName = text(entry?.displayName);
    const name = displayName ?? ids[0];
    if (!(date instanceof Date) || Number.isNaN(date.getTime()) || !name) {
      skipped++;
      continue;
    }

    const version = text(entry.displayVersion);
    const process = text(entry.processName);
    let kind: Kind = "package";
    // Not by content type: Apple also ships unrelated data as "config-data".
    if (SECURITY_NAMES.test(name)) kind = "security-data";
    else if (ids.length === 0 && /^macOS\b/i.test(name)) kind = "macos";

    // macOS and security data keep their recorded names; software shows the version on its own.
    const title = kind === "package" ? withoutVersion(name, version) : name;

    events.push({
      id: eventId(date.toISOString(), name, version, ids.join(","), process),
      date,
      kind,
      category: kind === "package" ? "software" : kind === "macos" ? "system" : "security",
      title,
      source: "Install History",
      version,
      versionSource: version ? "history" : undefined,
      packageIds: ids,
      process,
      // Show History stays with single identifiers.
      historyKey: ids.length === 1 ? ids[0] : undefined,
      compareKey: compareKey(ids, displayName && title, kind),
    });
  }
  return { events, skipped };
}
