import type {
  AIServiceId,
  ChatGPTOptions,
  GeminiOptions,
} from "./prompt-urls.js";

export const PRESETS_STORAGE_KEY = "prompt-presets";
export const PRESET_STORAGE_PREFIX = "prompt-preset:";
export const UPDATED_PRESET_STORAGE_PREFIX = "updated-prompt-preset:";
export const DELETED_PRESET_STORAGE_PREFIX = "deleted-prompt-preset:";
/** Filled with the focused browser tab's URL at run time instead of asking the user. */
// ChatGPT's reasoning slider, left to right: chatgpt-reasoning.ts selects a
// level by its position here, since the slider's labels follow the UI language.
export const CHATGPT_REASONING_EFFORTS = [
  { value: "instant", title: "Instant" },
  { value: "medium", title: "Medium" },
  { value: "high", title: "High" },
  { value: "extra-high", title: "Extra High" },
  { value: "pro", title: "Pro" },
] as const;

export type ChatGPTReasoningEffort =
  (typeof CHATGPT_REASONING_EFFORTS)[number]["value"];

/** Keep in sync with the `browser` preference in package.json. */
export const BROWSERS = [
  { value: "com.google.Chrome", title: "Google Chrome" },
  { value: "com.apple.Safari", title: "Safari" },
  { value: "com.vivaldi.Vivaldi", title: "Vivaldi" },
  { value: "company.thebrowser.Browser", title: "Arc" },
  { value: "com.ardia.browser", title: "Ardia" },
  { value: "com.brave.Browser", title: "Brave" },
  { value: "com.microsoft.edgemac", title: "Microsoft Edge" },
  { value: "org.mozilla.firefox", title: "Firefox" },
  { value: "com.citrolabs.ego.lite", title: "ego lite" },
] as const;

export type BrowserId = (typeof BROWSERS)[number]["value"];

export const BROWSER_URL_ARGUMENT = "browser-url";

export type PresetServiceCounts = Record<AIServiceId, number>;

export interface PromptPreset {
  id: string;
  name: string;
  template: string;
  serviceCounts: PresetServiceCounts;
  chatgpt?: ChatGPTOptions;
  gemini?: GeminiOptions;
  /** Overrides the extension's browser preference. */
  browser?: BrowserId;
  /** Display-only label; extensions cannot read Raycast's Quicklink hotkeys. */
  hotkey?: string;
}

const ARGUMENT_PATTERN = /\{([\p{L}_][\p{L}\p{N}_-]*)\}/gu;
// Services that existed before saved prompts moved to per-preset storage; the
// legacy collection is only valid when every one of them has a count.
const LEGACY_SERVICE_IDS = [
  "chatgpt",
  "claude",
  "grok",
  "perplexity",
] as const satisfies readonly AIServiceId[];
const PRESET_SERVICE_IDS = [
  ...LEGACY_SERVICE_IDS,
  "gemini",
] as const satisfies readonly AIServiceId[];

// Gemini starts off so adding it doesn't open extra tabs by default.
export const DEFAULT_SERVICE_COUNTS: PresetServiceCounts = Object.fromEntries(
  PRESET_SERVICE_IDS.map((serviceId) => [
    serviceId,
    serviceId === "gemini" ? 0 : 1,
  ]),
) as PresetServiceCounts;

export function extractTemplateArguments(template: string): string[] {
  const argumentsInOrder: string[] = [];
  const seen = new Set<string>();

  for (const match of template.matchAll(ARGUMENT_PATTERN)) {
    const argument = match[1];
    if (argument !== BROWSER_URL_ARGUMENT && !seen.has(argument)) {
      seen.add(argument);
      argumentsInOrder.push(argument);
    }
  }

  return argumentsInOrder;
}

export function usesBrowserUrl(template: string): boolean {
  return template.includes(`{${BROWSER_URL_ARGUMENT}}`);
}

export function canRunPresetImmediately(
  preset: Pick<PromptPreset, "template">,
): boolean {
  return extractTemplateArguments(preset.template).length === 0;
}

export function renderPromptTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(ARGUMENT_PATTERN, (_, argument: string) => {
    const value = getTemplateArgumentValue(values, argument);
    if (value === undefined) {
      throw new Error(`Missing value for {${argument}}`);
    }
    return value;
  });
}

export function getTemplateArgumentValue(
  values: Record<string, string>,
  argument: string,
): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(values, argument)) return undefined;
  const value: unknown = values[argument];
  return typeof value === "string" ? value : undefined;
}

export function deserializePresets(value: unknown): PromptPreset[] {
  if (typeof value !== "string") return [];

  try {
    const candidates: unknown = JSON.parse(value);
    if (!Array.isArray(candidates)) return [];

    const presets: PromptPreset[] = [];
    const seenIds = new Set<string>();
    for (const candidate of candidates) {
      const preset = parsePreset(candidate);
      if (preset && !seenIds.has(preset.id)) {
        presets.push(preset);
        seenIds.add(preset.id);
      }
    }
    return presets;
  } catch {
    return [];
  }
}

export function deserializeLegacyPresets(
  value: unknown,
): PromptPreset[] | undefined {
  if (typeof value !== "string") return undefined;

  try {
    const candidates: unknown = JSON.parse(value);
    if (!Array.isArray(candidates)) return undefined;

    const presets: PromptPreset[] = [];
    const seenIds = new Set<string>();
    for (const candidate of candidates) {
      const preset = parsePreset(candidate);
      if (
        !preset ||
        !hasValidStoredServiceCounts(candidate) ||
        seenIds.has(preset.id)
      ) {
        return undefined;
      }
      presets.push(preset);
      seenIds.add(preset.id);
    }
    return presets;
  } catch {
    return undefined;
  }
}

export function deserializePreset(value: unknown): PromptPreset | undefined {
  if (typeof value !== "string") return undefined;

  try {
    return parsePreset(JSON.parse(value));
  } catch {
    return undefined;
  }
}

export function presetStorageKey(id: string): string {
  return `${PRESET_STORAGE_PREFIX}${id}`;
}

export function serializeStoredPreset(
  preset: PromptPreset,
  updatedAt: number,
): string {
  return JSON.stringify({ ...preset, updatedAt });
}

export function storedPresetUpdatedAt(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const record: unknown = JSON.parse(value);
    return isRecord(record)
      ? validPresetTimestamp(record.updatedAt)
      : undefined;
  } catch {
    return undefined;
  }
}

export function validPresetTimestamp(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

export function deletedPresetStorageKey(id: string): string {
  return `${DELETED_PRESET_STORAGE_PREFIX}${id}`;
}

export function updatedPresetStorageKey(id: string): string {
  return `${UPDATED_PRESET_STORAGE_PREFIX}${id}`;
}

export function buildPresetDeeplink(
  ownerOrAuthorName: string,
  extensionName: string,
  presetId: string,
): string {
  const context = encodeURIComponent(JSON.stringify({ presetId }));
  return `raycast://extensions/${encodeURIComponent(ownerOrAuthorName)}/${encodeURIComponent(extensionName)}/run-presets?context=${context}`;
}

function parsePreset(value: unknown): PromptPreset | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value.id !== "string" || !value.id.trim()) return undefined;
  if (typeof value.name !== "string" || !value.name.trim()) return undefined;
  if (typeof value.template !== "string" || !value.template.trim()) {
    return undefined;
  }

  const storedCounts = isRecord(value.serviceCounts) ? value.serviceCounts : {};
  const serviceCounts = Object.fromEntries(
    PRESET_SERVICE_IDS.map((serviceId) => {
      const count = storedCounts[serviceId];
      return [
        serviceId,
        typeof count === "number" &&
        Number.isInteger(count) &&
        count >= 0 &&
        count <= 5
          ? count
          : 0,
      ];
    }),
  ) as PresetServiceCounts;

  const chatgpt = parseChatGPTOptions(value.chatgpt);
  const gemini = parseGeminiOptions(value.gemini);
  const browser = parseBrowser(value.browser);
  const hotkey = parseHotkeyLabel(value.hotkey);
  return {
    id: value.id.trim(),
    name: value.name.trim(),
    template: value.template,
    serviceCounts,
    ...(chatgpt ? { chatgpt } : {}),
    ...(gemini ? { gemini } : {}),
    ...(browser ? { browser } : {}),
    ...(hotkey ? { hotkey } : {}),
  };
}

export function parseBrowser(value: unknown): BrowserId | undefined {
  return BROWSERS.find((browser) => browser.value === value)?.value;
}

export function parseHotkeyLabel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const label = value.trim();
  return label && label.length <= 40 ? label : undefined;
}

export function parseChatGPTOptions(
  value: unknown,
): ChatGPTOptions | undefined {
  if (!isRecord(value)) return undefined;
  const options: ChatGPTOptions = {};
  if (value.temporaryChat === true) options.temporaryChat = true;
  if (typeof value.model === "string" && /^[\w.-]+$/.test(value.model)) {
    options.model = value.model;
  }
  const effort = CHATGPT_REASONING_EFFORTS.find(
    ({ value: effortValue }) => effortValue === value.reasoningEffort,
  );
  if (effort) options.reasoningEffort = effort.value;
  return Object.keys(options).length > 0 ? options : undefined;
}

export function parseGeminiOptions(value: unknown): GeminiOptions | undefined {
  return isRecord(value) && value.deepResearch === true
    ? { deepResearch: true }
    : undefined;
}

function hasValidStoredServiceCounts(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.serviceCounts)) return false;
  const serviceCounts = value.serviceCounts;

  return LEGACY_SERVICE_IDS.every((serviceId) => {
    const count = serviceCounts[serviceId];
    return (
      typeof count === "number" &&
      Number.isInteger(count) &&
      count >= 0 &&
      count <= 5
    );
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
