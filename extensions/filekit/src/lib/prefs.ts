import { type Application, getPreferenceValues } from "@raycast/api";
import type { ConflictPolicy } from "./filesystem/create";
import { defaultFolderFromPref } from "./finder/context";
import { clampHistory } from "./operations/journal";
import { parseExtraPaths, searchPaths } from "./shell/which";
import { validateFileName } from "./validation/filename";

export type AfterCreate = "reveal" | "open" | "both" | "none";

interface RawPreferences {
  defaultFolder?: string;
  afterCreate?: string;
  defaultFileName?: string;
  defaultType?: string;
  includeStarterContent?: boolean;
  defaultEditor?: Application;
  preferredTerminal?: Application;
  textEditor?: Application;
  imageEditor?: Application;
  gitClient?: Application;
  showFavorites?: boolean;
  showRecents?: boolean;
  conflictPolicy?: string;
  confirmDestructive?: boolean;
  operationHistory?: boolean;
  maxHistory?: string;
  customExtensions?: string;
  extraExecutablePaths?: string;
  maxExtractGB?: string;
  imageQuality?: string;
}

export interface Preferences {
  defaultFolder: string;
  afterCreate: AfterCreate;
  defaultFileName: string;
  defaultType: string;
  includeStarterContent: boolean;
  defaultEditor?: Application;
  preferredTerminal?: Application;
  textEditor?: Application;
  imageEditor?: Application;
  gitClient?: Application;
  showFavorites: boolean;
  showRecents: boolean;
  conflictPolicy: ConflictPolicy;
  confirmDestructive: boolean;
  operationHistory: boolean;
  maxHistory: number;
  customExtensions: string;
  executablePaths: string[];
  maxExtractBytes: number;
  /** 1–100 for lossy image, audio and WebP output. */
  quality: number;
}

const AFTER_CREATE = new Set(["reveal", "open", "both", "none"]);
const POLICIES = new Set(["keep-both", "skip", "replace", "ask"]);

export function clampExtractGB(value: number): number {
  return Number.isFinite(value) ? Math.min(1024, Math.max(0.1, value)) : 10;
}

export function getPrefs(): Preferences {
  const raw = getPreferenceValues<RawPreferences>();
  const nameCheck = validateFileName(raw.defaultFileName ?? "");
  return {
    defaultFolder: defaultFolderFromPref(raw.defaultFolder),
    afterCreate: AFTER_CREATE.has(raw.afterCreate ?? "") ? (raw.afterCreate as AfterCreate) : "reveal",
    defaultFileName: nameCheck.ok ? nameCheck.name : "untitled",
    defaultType: raw.defaultType || "txt",
    includeStarterContent: raw.includeStarterContent ?? true,
    defaultEditor: raw.defaultEditor?.path ? raw.defaultEditor : undefined,
    preferredTerminal: raw.preferredTerminal?.path ? raw.preferredTerminal : undefined,
    textEditor: raw.textEditor?.path ? raw.textEditor : undefined,
    imageEditor: raw.imageEditor?.path ? raw.imageEditor : undefined,
    gitClient: raw.gitClient?.path ? raw.gitClient : undefined,
    showFavorites: raw.showFavorites ?? true,
    showRecents: raw.showRecents ?? true,
    conflictPolicy: POLICIES.has(raw.conflictPolicy ?? "") ? (raw.conflictPolicy as ConflictPolicy) : "keep-both",
    confirmDestructive: raw.confirmDestructive ?? true,
    operationHistory: raw.operationHistory ?? true,
    maxHistory: clampHistory(Number.parseInt(raw.maxHistory ?? "100", 10)),
    customExtensions: raw.customExtensions ?? "",
    executablePaths: searchPaths(parseExtraPaths(raw.extraExecutablePaths)),
    quality: Math.min(100, Math.max(1, Number.parseInt(raw.imageQuality ?? "80", 10) || 80)),
    maxExtractBytes: clampExtractGB(Number.parseFloat(raw.maxExtractGB ?? "10")) * 1024 ** 3,
  };
}
