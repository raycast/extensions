import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import yaml from "js-yaml";

export interface TabbyProfile {
  id: string;
  name: string;
  type: string;
  group?: string;
}

interface ProfileResult {
  profiles: TabbyProfile[];
  error?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export async function getTabbyProfiles(path: string): Promise<ProfileResult> {
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch {
    return { profiles: [], error: "Cannot read the configuration. Check the Tabby Config Path and file permissions." };
  }

  let config: unknown;
  try {
    config = yaml.load(content);
  } catch (error) {
    // YAMLException includes source excerpts which may contain credentials.
    const mark = error instanceof yaml.YAMLException && error.mark;
    return {
      profiles: [],
      error: mark ? `Invalid YAML at line ${mark.line + 1}, column ${mark.column + 1}.` : "Invalid YAML.",
    };
  }

  if (config == null) return { profiles: [] };
  if (!isRecord(config) || (config.profiles !== undefined && !Array.isArray(config.profiles))) {
    return { profiles: [], error: "Expected a Tabby configuration with a list of profiles." };
  }

  const groups = new Map<string, string>();
  if (Array.isArray(config.groups)) {
    for (const group of config.groups) {
      if (isRecord(group) && hasText(group.id) && hasText(group.name)) groups.set(group.id, group.name);
    }
  }

  const profiles = new Map<string, TabbyProfile>();
  for (const profile of config.profiles ?? []) {
    if (!isRecord(profile) || !hasText(profile.name)) continue;
    const type = hasText(profile.type) ? profile.type : "local";
    const group = hasText(profile.group) ? profile.group : undefined;
    // Keep storage keys stable across reloads without storing profile names or configuration paths.
    const key = hasText(profile.id) ? [path, profile.id] : [path, type, group, profile.name];
    const id = createHash("sha256").update(JSON.stringify(key)).digest("hex");
    profiles.set(id, { id, name: profile.name, type, group: group ? groups.get(group) : undefined });
  }

  if (config.profiles?.length && !profiles.size) return { profiles: [], error: "No valid named profiles found." };
  return { profiles: [...profiles.values()] };
}

export function recordLaunch(recent: string[], id: string) {
  return [id, ...recent.filter((item) => item !== id)].slice(0, 5);
}

export function getSections(profiles: TabbyProfile[], favorites: string[], recent: string[]) {
  const remaining = new Map(profiles.map((profile) => [profile.id, profile]));
  const sections: { key: string; title: string; profiles: TabbyProfile[] }[] = [];
  function takeProfiles(key: string, title: string, ids: string[]) {
    const items: TabbyProfile[] = [];
    for (const id of ids) {
      const profile = remaining.get(id);
      if (profile) {
        items.push(profile);
        remaining.delete(id);
      }
    }
    if (items.length) sections.push({ key, title, profiles: items });
  }

  takeProfiles("favorites", "Favorites", favorites);
  takeProfiles("recent", "Recently Opened", recent);
  const groups = new Map<string | undefined, TabbyProfile[]>();
  for (const profile of remaining.values()) {
    const items = groups.get(profile.group) ?? [];
    items.push(profile);
    groups.set(profile.group, items);
  }
  for (const [group, items] of groups) {
    sections.push({ key: group ? `group:${group}` : "ungrouped", title: group ?? "Ungrouped", profiles: items });
  }
  return sections;
}
