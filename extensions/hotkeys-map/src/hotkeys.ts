import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import starter from "../assets/hotkeys-data";
import {
  macosLayer,
  type Binding,
  type Hotkey,
  type HotkeysData,
  type Layer,
} from "../assets/keyboard-map";

const directory = join(
  homedir(),
  "Library",
  "Application Support",
  "RaycastHotkeysMap",
);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function binding(value: unknown): value is Binding {
  return (
    record(value) &&
    typeof value.title === "string" &&
    typeof value.key === "string" &&
    typeof value.combo === "string" &&
    strings(value.mods)
  );
}

function layer(value: unknown): value is Layer {
  return (
    record(value) &&
    typeof value.name === "string" &&
    Array.isArray(value.hotkeys) &&
    value.hotkeys.every(binding)
  );
}

function parseSnapshot(raw: unknown, isBundled: boolean) {
  if (!record(raw) || !record(raw.groups) || !Array.isArray(raw.hotkeys))
    throw new Error("Invalid hotkeys file");
  const groups: HotkeysData["groups"] = Object.create(null);
  for (const [id, group] of Object.entries(raw.groups)) {
    if (record(group) && typeof group.name === "string") {
      groups[id] = {
        name: group.name,
        color: typeof group.color === "string" ? group.color : "#94a3b8",
      };
    }
  }
  const titles = record(raw.customTitles) ? raw.customTitles : {};
  const hotkeys: Hotkey[] = [];
  for (const item of raw.hotkeys) {
    if (record(item) && item.cleared) continue;
    if (!record(item) || !binding(item) || typeof item.group !== "string")
      throw new Error("Invalid shortcut in hotkeys file");
    if (!item.key) continue;
    const settingId =
      typeof item.settingId === "string" ? item.settingId : undefined;
    const title = (settingId && titles[settingId]) || titles[item.combo];
    hotkeys.push({
      ...item,
      settingId,
      group: item.group,
      sub: typeof item.sub === "string" ? item.sub : undefined,
      title: typeof title === "string" ? title : item.title,
    });
  }
  const aliases: HotkeysData["aliases"] = [];
  if (Array.isArray(raw.aliases)) {
    for (const a of raw.aliases) {
      if (
        record(a) &&
        typeof a.alias === "string" &&
        typeof a.title === "string"
      ) {
        aliases.push({
          alias: a.alias,
          title: a.title,
          group: typeof a.group === "string" ? a.group : undefined,
        });
      }
    }
  }
  const macos = record(raw.customApps) ? raw.customApps.macos : undefined;
  const layers = layer(macos)
    ? [macos]
    : strings(raw.hiddenApps) && raw.hiddenApps.includes("macos")
      ? []
      : [macosLayer];
  return {
    groups,
    hotkeys,
    aliases,
    layers,
    ignored: new Set(strings(raw.ignoredConflicts) ? raw.ignoredConflicts : []),
    starter:
      isBundled || (raw.isStarterData === true && raw.hasUserHotkeys !== true),
    hyperIncludeShift: raw.hyperIncludeShift === true,
    hyperKeyPhysical:
      typeof raw.hyperKeyPhysical === "string" ? raw.hyperKeyPhysical : "Caps",
  };
}

export async function loadHotkeys(folder = directory) {
  const unreadable: string[] = [];
  for (const name of ["user-state.json", "hotkeys.json"]) {
    let json: string;
    try {
      json = await readFile(join(folder, name), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    try {
      const snapshot = parseSnapshot(JSON.parse(json), false);
      const source = snapshot.starter ? "the starter map" : "the backup map";
      return {
        ...snapshot,
        fallbackWarning: fallbackWarning(unreadable, source),
      };
    } catch {
      unreadable.push(name);
    }
  }
  return {
    ...parseSnapshot(starter, true),
    fallbackWarning: fallbackWarning(unreadable, "the starter map"),
  };
}

function fallbackWarning(
  unreadable: string[],
  source: string,
): string | undefined {
  if (unreadable.length === 0) return;
  return `Could not load ${unreadable.join(" or ")}. Showing ${source}.`;
}

export type Snapshot = Awaited<ReturnType<typeof loadHotkeys>>;

export function shortcutRows(data: HotkeysData) {
  const counts = new Map<string, number>();
  function identify(parts: (string | undefined)[]) {
    const id = JSON.stringify(parts);
    const occurrence = counts.get(id) || 0;
    counts.set(id, occurrence + 1);
    return id + occurrence;
  }
  return [
    ...data.hotkeys.map((h) => ({
      id: identify(
        h.settingId
          ? ["binding", h.settingId]
          : ["binding", h.group, h.title, h.combo],
      ),
      title: h.title,
      value: h.combo,
      group: data.groups[h.group]?.name || h.group,
      hotkey: h,
    })),
    ...data.aliases.map((a) => ({
      id: identify(["alias", a.alias, a.title, a.group]),
      title: a.title,
      value: a.alias,
      group: a.group || "Aliases",
      hotkey: undefined,
    })),
  ];
}
