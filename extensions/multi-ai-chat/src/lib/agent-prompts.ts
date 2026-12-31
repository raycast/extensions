import { AI_SERVICES, type ServiceCounts } from "./prompt-urls.js";
import {
  type BrowserId,
  BROWSERS,
  DEFAULT_SERVICE_COUNTS,
  extractTemplateArguments,
  getTemplateArgumentValue,
  parseBrowser,
  parseChatGPTOptions,
  parseGeminiOptions,
  parseHotkeyLabel,
  type PresetServiceCounts,
  type PromptPreset,
} from "./presets.js";

type Input = Record<string, unknown>;

/** Agents get an error for unknown fields instead of a silently ignored one. */
export function parseInput(value: unknown, fields: string[]): Input {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Expected a JSON object with: ${fields.join(", ")}`);
  }
  const unknownField = Object.keys(value).find((key) => !fields.includes(key));
  if (unknownField !== undefined) {
    throw new Error(
      `Unknown field "${unknownField}". Expected: ${fields.join(", ")}`,
    );
  }
  return value as Input;
}

export function requireText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`"${field}" must be a non-empty string`);
  }
  return value;
}

/** Omitted services keep their count in `base`. */
export function parseServiceCounts(
  value: unknown,
  base: ServiceCounts = {},
): PresetServiceCounts {
  const ids = AI_SERVICES.map(({ id }) => id);
  const counts = { ...base, ...parseInput(value, ids) };
  for (const id of ids) {
    const count: unknown = (counts[id] ??= 0);
    if (!Number.isInteger(count) || Number(count) < 0 || Number(count) > 5) {
      throw new Error(`"serviceCounts.${id}" must be an integer from 0 to 5`);
    }
  }
  if (ids.every((id) => counts[id] === 0)) {
    throw new Error("At least one service needs 1 or more tabs");
  }
  return counts as PresetServiceCounts;
}

export const PROMPT_FIELDS = [
  "name",
  "template",
  "serviceCounts",
  "chatgpt",
  "gemini",
  "browser",
  "hotkey",
];

export function requireBrowser(value: unknown): BrowserId {
  const browser = parseBrowser(value);
  if (!browser) {
    const ids = BROWSERS.map((option) => option.value).join(", ");
    throw new Error(`"browser" must be one of: ${ids}`);
  }
  return browser;
}

/** Applies `changes` to `base`; null clears an optional field or option. */
export function buildPrompt(
  id: string,
  base: PromptPreset | undefined,
  changes: Input,
): PromptPreset {
  const chatgpt = mergeOptions(
    base?.chatgpt,
    changes.chatgpt,
    "chatgpt",
    ["model", "temporaryChat", "reasoningEffort"],
    parseChatGPTOptions,
  );
  const gemini = mergeOptions(
    base?.gemini,
    changes.gemini,
    "gemini",
    ["deepResearch"],
    parseGeminiOptions,
  );
  const browserInput =
    changes.browser === undefined ? base?.browser : changes.browser;
  const browser =
    browserInput == null ? undefined : requireBrowser(browserInput);
  const hotkeyInput =
    changes.hotkey === undefined ? base?.hotkey : changes.hotkey;
  const hotkey = parseHotkeyLabel(hotkeyInput);
  if (hotkeyInput != null && !hotkey) {
    throw new Error('"hotkey" must be a label with 1 to 40 characters');
  }
  return {
    id,
    name: requireText(changes.name ?? base?.name, "name").trim(),
    template: requireText(changes.template ?? base?.template, "template"),
    serviceCounts:
      changes.serviceCounts === undefined
        ? (base?.serviceCounts ?? DEFAULT_SERVICE_COUNTS)
        : parseServiceCounts(changes.serviceCounts, base?.serviceCounts),
    ...(chatgpt ? { chatgpt } : {}),
    ...(gemini ? { gemini } : {}),
    ...(browser ? { browser } : {}),
    ...(hotkey ? { hotkey } : {}),
  };
}

function mergeOptions<T extends object>(
  base: T | undefined,
  changes: unknown,
  field: string,
  keys: string[],
  parse: (value: unknown) => T | undefined,
): T | undefined {
  if (changes === undefined) return base;
  if (changes === null) return undefined;
  const merged = Object.fromEntries(
    Object.entries({ ...base, ...parseInput(changes, keys) }).filter(
      ([, value]) => value !== null && value !== false,
    ),
  );
  const options = parse(merged);
  // The parser drops values it doesn't support.
  const invalid = Object.keys(merged).find(
    (key) => !options || !(key in options),
  );
  if (invalid) throw new Error(`Unsupported value for "${field}.${invalid}"`);
  return options;
}

export function parseArgumentValues(
  template: string,
  value: unknown = {},
): Record<string, string> {
  const names = extractTemplateArguments(template);
  const values = parseInput(value, names) as Record<string, string>;
  const missing = names.filter(
    (name) => !getTemplateArgumentValue(values, name)?.trim(),
  );
  if (missing.length > 0) {
    throw new Error(`Missing text values for: ${missing.join(", ")}`);
  }
  return values;
}
