import { tryReadJSONPref } from "./plist";
import { readShortcutKeys, type ShortcutKeys } from "./urls";

const DEFAULT_MODE_ID = "00000000-0000-4000-8000-000000000001";

interface SavedMode {
  id?: unknown;
  name?: unknown;
  description?: unknown;
  transcriptionModelID?: unknown;
  triggerPhrases?: unknown;
  triggerWords?: unknown;
  prompt?: unknown;
  modeMac?: unknown;
  mode?: unknown;
  isEnabled?: unknown;
  shortcut?: { keys?: unknown };
  shortcutsMac?: Array<{ trigger?: { keys?: { _0?: unknown } } }>;
}

export interface DictationMode {
  id: string;
  name: string;
  description?: string;
  modelId?: string;
  triggers: string[];
  main: boolean;
  legacy: boolean;
  usesAI: boolean;
  sendsAfterPaste: boolean;
  shortcut?: ShortcutKeys;
}

function nonempty(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

function summarize(
  value: unknown,
  legacy = false,
  main = false,
): DictationMode | undefined {
  if (!value || typeof value !== "object") return undefined;
  const mode = value as SavedMode;
  const id = nonempty(mode.id);
  if (!id || mode.isEnabled === false) return undefined;
  main ||= id === DEFAULT_MODE_ID;
  const triggers = legacy ? mode.triggerPhrases : mode.triggerWords;
  const shortcuts = Array.isArray(mode.shortcutsMac) ? mode.shortcutsMac : [];
  const shortcut = legacy
    ? readShortcutKeys(mode.shortcut?.keys)
    : shortcuts
        .map((shortcut) => readShortcutKeys(shortcut?.trigger?.keys?._0, true))
        .find(Boolean);

  return {
    id,
    name: nonempty(mode.name) ?? (main ? "Default Mode" : "Untitled Mode"),
    description: nonempty(mode.description),
    modelId: nonempty(mode.transcriptionModelID),
    triggers: Array.isArray(triggers)
      ? triggers.filter((word): word is string => typeof word === "string")
      : [],
    main,
    legacy,
    usesAI: Boolean(nonempty(mode.prompt)),
    sendsAfterPaste: (mode.modeMac ?? mode.mode) === "pasteAndSend",
    shortcut,
  };
}

export function parseSavedModes(value: unknown): DictationMode[] {
  const settings = value as {
    envelope?: { items?: Array<{ value?: unknown }> };
  } | null;
  const items = settings?.envelope?.items;
  if (!Array.isArray(items))
    throw new Error(
      "This version of Spokenly uses an unrecognized modes format.",
    );
  const modes = new Map<string, DictationMode>();
  for (const item of items) {
    const mode = summarize(item?.value);
    if (mode && !modes.has(mode.id)) modes.set(mode.id, mode);
  }
  return [...modes.values()].sort((a, b) => Number(b.main) - Number(a.main));
}

export async function loadModes(): Promise<DictationMode[]> {
  const current = tryReadJSONPref<unknown>("modes.v2");
  if (current !== null) return parseSavedModes(current);

  const legacyMain = summarize(
    tryReadJSONPref<unknown>("mainPrompt"),
    true,
    true,
  );
  const commands = tryReadJSONPref<unknown>("quickCommands");
  const modes = Array.isArray(commands)
    ? commands.map((command) => summarize(command, true))
    : [];
  return [
    ...(legacyMain ? [legacyMain] : []),
    ...modes.filter((mode): mode is DictationMode => !!mode),
  ];
}
