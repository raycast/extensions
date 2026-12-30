import { getPreferenceValues } from "@raycast/api";
import * as fs from "fs";
import * as fsAsync from "fs/promises";
import { homedir, platform } from "os";
import path from "path";
import { GlobalPreferences } from "../../utils/preferences";
import { ObsidianVault } from "./vault";

function obsidianJsonPath(): string {
  switch (platform()) {
    case "win32":
      return path.join(process.env.APPDATA ?? path.join(homedir(), "AppData", "Roaming"), "obsidian", "obsidian.json");
    case "linux":
      return path.join(process.env.XDG_CONFIG_HOME ?? path.join(homedir(), ".config"), "obsidian", "obsidian.json");
    default:
      return path.join(homedir(), "Library", "Application Support", "obsidian", "obsidian.json");
  }
}

interface ObsidianVaultJSON {
  path: string;
  ts: number;
  open: boolean;
}

export interface ObsidianJSON {
  vaults: Record<string, ObsidianVaultJSON>;
}

export function getVaultNameFromPath(vaultPath: string): string | undefined {
  if (vaultPath === "") {
    return undefined;
  }
  return path.basename(vaultPath);
}

/** Expands a leading "~" to the user's home folder, the way a shell does for "~/obsidian/Personal". */
export function expandHomePath(vaultPath: string): string {
  if (vaultPath === "~") {
    return homedir();
  }
  if (vaultPath.startsWith("~/") || vaultPath.startsWith(`~${path.sep}`)) {
    return path.join(homedir(), vaultPath.slice(2));
  }
  return vaultPath;
}

export function getVaultsFromPreferences(): ObsidianVault[] {
  const pref: GlobalPreferences = getPreferenceValues();
  // The preference can actually be undefined instead of a string on first install -> default to empty string
  const vaultString = pref.vaultPath ?? "";

  return vaultString
    .split(",")
    .map((vaultPath) => expandHomePath(vaultPath.trim()))
    .filter((vaultPath) => vaultPath !== "")
    .filter((vaultPath) => fs.existsSync(vaultPath))
    .map((vault) => ({
      name: getVaultNameFromPath(vault) ?? "invalid vault name",
      key: vault,
      path: vault,
    }));
}

export async function getVaultsFromObsidianJson(): Promise<ObsidianVault[]> {
  const jsonPath = path.resolve(obsidianJsonPath());

  try {
    const obsidianJson = JSON.parse(await fsAsync.readFile(jsonPath, "utf8")) as ObsidianJSON;
    return Object.values(obsidianJson.vaults).map(({ path }) => ({
      name: getVaultNameFromPath(path) ?? "invalid vault name",
      key: path,
      path,
    }));
  } catch {
    return [];
  }
}

export async function getVaultsFromPreferencesOrObsidianJson(): Promise<ObsidianVault[]> {
  let vaults = getVaultsFromPreferences();
  if (vaults.length === 0) {
    vaults = await getVaultsFromObsidianJson();
  }
  return vaults;
}

/**
 * Validates that a note path is within a configured vault.
 * Returns true if the path starts with any vault path, false otherwise.
 */
export function validateNotePath(notePath: string, vaults: ObsidianVault[]): boolean {
  return vaults.some((vault) => notePath.startsWith(vault.path));
}

export enum ObsidianTargetType {
  OpenVault = "obsidian://open?vault=",
  OpenPath = "obsidian://open?path=",
  OpenWorkspace = "obsidian://adv-uri?",
  DailyNote = "obsidian://adv-uri?daily=true&vault=",
  DailyNoteAppend = "obsidian://adv-uri?daily=true&",
  NewNote = "obsidian://new?vault=",
  AppendTask = "obsidian://adv-uri?mode=append&filepath=",
  AppendToNote = "obsidian://adv-uri?filepath=",
}

export type ObsidianTarget =
  | { type: ObsidianTargetType.OpenVault; vault: ObsidianVault }
  | { type: ObsidianTargetType.OpenPath; path: string }
  | {
      type: ObsidianTargetType.OpenWorkspace;
      vault: ObsidianVault;
      workspace: string;
    }
  | { type: ObsidianTargetType.DailyNote; vault: ObsidianVault }
  | {
      type: ObsidianTargetType.DailyNoteAppend;
      vault: ObsidianVault;
      text: string;
      heading?: string;
      prepend?: boolean;
      silent?: boolean;
    }
  | {
      type: ObsidianTargetType.NewNote;
      vault: ObsidianVault;
      name: string;
      content?: string;
    }
  | {
      type: ObsidianTargetType.AppendTask;
      vault: ObsidianVault;
      text: string;
      path: string;
      heading?: string;
      silent?: boolean;
    }
  | {
      type: ObsidianTargetType.AppendToNote;
      vault: ObsidianVault;
      text: string;
      path: string;
      mode: "append" | "prepend" | "overwrite";
      heading?: string;
      silent?: boolean;
    };

export function getObsidianTarget(target: ObsidianTarget) {
  switch (target.type) {
    case ObsidianTargetType.OpenVault: {
      return ObsidianTargetType.OpenVault + encodeURIComponent(target.vault.name);
    }
    case ObsidianTargetType.OpenPath: {
      return ObsidianTargetType.OpenPath + encodeURIComponent(target.path);
    }
    case ObsidianTargetType.OpenWorkspace: {
      return (
        ObsidianTargetType.OpenWorkspace +
        "vault=" +
        encodeURIComponent(target.vault.name) +
        "&workspace=" +
        encodeURIComponent(target.workspace)
      );
    }
    case ObsidianTargetType.DailyNote: {
      return ObsidianTargetType.DailyNote + encodeURIComponent(target.vault.name);
    }
    case ObsidianTargetType.DailyNoteAppend: {
      const headingParam = target.heading ? "&heading=" + encodeURIComponent(target.heading) : "";
      return (
        ObsidianTargetType.DailyNoteAppend +
        (target.prepend ? "&mode=prepend" : "&mode=append") +
        "&data=" +
        encodeURIComponent(target.text) +
        "&vault=" +
        encodeURIComponent(target.vault.name) +
        headingParam +
        (target.silent ? "&openmode=silent" : "")
      );
    }
    case ObsidianTargetType.NewNote: {
      return (
        ObsidianTargetType.NewNote +
        encodeURIComponent(target.vault.name) +
        "&name=" +
        encodeURIComponent(target.name) +
        "&content=" +
        encodeURIComponent(target.content || "")
      );
    }
    case ObsidianTargetType.AppendTask: {
      const headingParam = target.heading ? "&heading=" + encodeURIComponent(target.heading) : "";
      return (
        ObsidianTargetType.AppendTask +
        encodeURIComponent(target.path) +
        "&data=" +
        encodeURIComponent(target.text) +
        "&vault=" +
        encodeURIComponent(target.vault.name) +
        headingParam +
        (target.silent ? "&openmode=silent" : "")
      );
    }
    case ObsidianTargetType.AppendToNote: {
      const headingParam = target.heading ? "&heading=" + encodeURIComponent(target.heading) : "";
      return (
        ObsidianTargetType.AppendToNote +
        encodeURIComponent(target.path) +
        "&vault=" +
        encodeURIComponent(target.vault.name) +
        "&data=" +
        encodeURIComponent(target.text) +
        "&mode=" +
        target.mode +
        headingParam +
        (target.silent ? "&openmode=silent" : "")
      );
    }
    default: {
      return "";
    }
  }
}
