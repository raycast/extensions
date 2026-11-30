import { buildPools } from "./charset";
import { createDefaultConfig, createDefaultMemorable, createDefaultPin } from "./defaults";
import { memorableSeparatorError } from "./memorable";
import { defaultPolicyFor } from "./policy";
import {
  CONFIG_VERSION,
  MAX_LENGTH,
  MAX_PIN_LENGTH,
  MAX_WORD_COUNT,
  MIN_LENGTH,
  MIN_PIN_LENGTH,
  MIN_WORD_COUNT,
  type ConfigField,
  type FieldError,
  type LoadResult,
  type MemorableConfig,
  type PasswordConfig,
  type PasswordDraft,
  type PasswordType,
  type PinConfig,
  type RandomConfig,
  type RandomPolicy,
  type ValidationResult,
} from "./types";

const LEGACY_RANDOM_FIELDS = [
  "length",
  "uppercase",
  "lowercase",
  "numbers",
  "symbols",
  "customSymbols",
  "excludeAmbiguous",
  "excludedCharacters",
] as const;

const RANDOM_FIELDS = [...LEGACY_RANDOM_FIELDS, "policy"] as const;

const POLICY_FIELDS = [
  "minimumLength",
  "maximumLength",
  "minimumUppercase",
  "minimumLowercase",
  "minimumDigits",
  "minimumSymbols",
] as const;

const KNOWN_VERSIONS = new Set([1, 2, CONFIG_VERSION]);

type RandomValidation = { ok: true; config: RandomConfig } | { ok: false; errors: readonly FieldError[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dedupe(value: string): string {
  const seen = new Set<string>();
  let result = "";
  for (const character of value) {
    if (seen.has(character)) {
      continue;
    }
    seen.add(character);
    result += character;
  }
  return result;
}

function stripWhitespace(value: string): string {
  return value.replace(/\s+/g, "");
}

function isPrintableAscii(character: string): boolean {
  const code = character.charCodeAt(0);
  return code >= 0x21 && code <= 0x7e;
}

function isAsciiPunctuation(character: string): boolean {
  return isPrintableAscii(character) && !/[A-Za-z0-9]/.test(character);
}

function normalizeSymbols(value: string): { ok: true; value: string } | { ok: false; message: string } {
  const stripped = stripWhitespace(value);
  for (const character of stripped) {
    if (!isAsciiPunctuation(character)) {
      return { ok: false, message: "Use printable ASCII symbols, not letters or digits." };
    }
  }
  return { ok: true, value: dedupe(stripped) };
}

function normalizeExcluded(value: string): { ok: true; value: string } | { ok: false; message: string } {
  const stripped = stripWhitespace(value);
  for (const character of stripped) {
    if (!isPrintableAscii(character)) {
      return { ok: false, message: "Excluded characters must be printable ASCII." };
    }
  }
  return { ok: true, value: dedupe(stripped) };
}

function freezeRandom(config: RandomConfig): RandomConfig {
  return Object.freeze({ ...config, policy: Object.freeze({ ...config.policy }) });
}

function policyErrors(config: RandomConfig): FieldError[] {
  const errors: FieldError[] = [];
  const policy = config.policy;
  const boundsReady =
    Number.isInteger(policy.minimumLength) &&
    Number.isInteger(policy.maximumLength) &&
    policy.minimumLength >= MIN_LENGTH &&
    policy.minimumLength <= MAX_LENGTH &&
    policy.maximumLength >= MIN_LENGTH &&
    policy.maximumLength <= MAX_LENGTH;

  if (
    !Number.isInteger(policy.minimumLength) ||
    policy.minimumLength < MIN_LENGTH ||
    policy.minimumLength > MAX_LENGTH
  ) {
    errors.push({ field: "minimumLength", message: "Enter a whole number from 4 to 128." });
  }
  if (
    !Number.isInteger(policy.maximumLength) ||
    policy.maximumLength < MIN_LENGTH ||
    policy.maximumLength > MAX_LENGTH
  ) {
    errors.push({ field: "maximumLength", message: "Enter a whole number from 4 to 128." });
  }
  if (boundsReady && policy.minimumLength > policy.maximumLength) {
    errors.push({ field: "maximumLength", message: "Minimum length cannot be greater than maximum length." });
  }
  if (boundsReady && policy.minimumLength <= policy.maximumLength) {
    if (config.length < policy.minimumLength || config.length > policy.maximumLength) {
      errors.push({
        field: "length",
        message: `Length must be from ${policy.minimumLength} to ${policy.maximumLength}.`,
      });
    }
  }

  const categories: Array<{ field: ConfigField; enabled: boolean; minimum: number; label: string }> = [
    { field: "minimumUppercase", enabled: config.uppercase, minimum: policy.minimumUppercase, label: "Uppercase" },
    { field: "minimumLowercase", enabled: config.lowercase, minimum: policy.minimumLowercase, label: "Lowercase" },
    { field: "minimumDigits", enabled: config.numbers, minimum: policy.minimumDigits, label: "Numbers" },
    { field: "minimumSymbols", enabled: config.symbols, minimum: policy.minimumSymbols, label: "Symbols" },
  ];
  let sum = 0;
  let minimumsAreNumbers = true;
  for (const category of categories) {
    if (!Number.isInteger(category.minimum) || category.minimum < 0 || category.minimum > config.length) {
      minimumsAreNumbers = false;
      errors.push({ field: category.field, message: `Enter a whole number from 0 to ${config.length}.` });
      continue;
    }
    if (!category.enabled && category.minimum !== 0) {
      errors.push({ field: category.field, message: `${category.label} is off, so its minimum must be 0.` });
    }
    sum += category.minimum;
  }
  if (minimumsAreNumbers && sum > config.length) {
    errors.push({
      field: "minimumUppercase",
      message: `These minimums add up to ${sum}, which is more than the length ${config.length}.`,
    });
  }
  return errors;
}

function semanticRandom(input: RandomConfig): RandomValidation {
  const errors: FieldError[] = [];

  if (!Number.isInteger(input.length) || input.length < MIN_LENGTH || input.length > MAX_LENGTH) {
    errors.push({ field: "length", message: "Enter a whole number from 4 to 128." });
  }

  if (!input.uppercase && !input.lowercase && !input.numbers && !input.symbols) {
    errors.push({ field: "categories", message: "Enable at least one character type." });
  }

  const symbols = normalizeSymbols(input.customSymbols);
  if (!symbols.ok) {
    errors.push({ field: "customSymbols", message: symbols.message });
  }

  const excluded = normalizeExcluded(input.excludedCharacters);
  if (!excluded.ok) {
    errors.push({ field: "excludedCharacters", message: excluded.message });
  }

  if (!symbols.ok || !excluded.ok || errors.some((error) => error.field === "length")) {
    return { ok: false, errors };
  }

  const config = freezeRandom({
    length: input.length,
    uppercase: input.uppercase,
    lowercase: input.lowercase,
    numbers: input.numbers,
    symbols: input.symbols,
    customSymbols: symbols.value,
    excludeAmbiguous: input.excludeAmbiguous,
    excludedCharacters: excluded.value,
    policy: input.policy,
  });

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const pools = buildPools(config);
  const emptied: string[] = [];
  if (config.uppercase && pools.uppercase.length === 0) {
    emptied.push("uppercase");
  }
  if (config.lowercase && pools.lowercase.length === 0) {
    emptied.push("lowercase");
  }
  if (config.numbers && pools.numbers.length === 0) {
    emptied.push("number");
  }
  if (config.symbols && pools.symbols.length === 0) {
    if (config.customSymbols.length === 0) {
      errors.push({ field: "customSymbols", message: "Enter at least one symbol." });
    } else {
      emptied.push("symbol");
    }
  }

  if (emptied.length > 0) {
    const field: ConfigField = config.excludedCharacters.length > 0 ? "excludedCharacters" : "excludeAmbiguous";
    errors.push({
      field,
      message:
        emptied.length === 1
          ? `These exclusions remove every ${emptied[0]} character.`
          : `These exclusions remove every character from: ${emptied.join(", ")}.`,
    });
  }

  errors.push(...policyErrors(config));

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, config };
}

function readRandomFields(
  input: Record<string, unknown>,
  fields: readonly string[],
): { ok: true; config: Omit<RandomConfig, "policy"> } | { ok: false; errors: readonly FieldError[] } {
  const keys = Object.keys(input);
  if (keys.length !== fields.length || fields.some((field) => !Object.hasOwn(input, field))) {
    return { ok: false, errors: [{ field: "length", message: "Settings have an unexpected shape." }] };
  }
  if (typeof input.length !== "number" || !Number.isInteger(input.length)) {
    return { ok: false, errors: [{ field: "length", message: "Length must be a whole number from 4 to 128." }] };
  }
  const uppercase = input.uppercase;
  const lowercase = input.lowercase;
  const numbers = input.numbers;
  const symbols = input.symbols;
  const excludeAmbiguous = input.excludeAmbiguous;
  const customSymbols = input.customSymbols;
  const excludedCharacters = input.excludedCharacters;
  if (
    typeof uppercase !== "boolean" ||
    typeof lowercase !== "boolean" ||
    typeof numbers !== "boolean" ||
    typeof symbols !== "boolean" ||
    typeof excludeAmbiguous !== "boolean"
  ) {
    return { ok: false, errors: [{ field: "uppercase", message: "Expected a boolean." }] };
  }
  if (typeof customSymbols !== "string" || typeof excludedCharacters !== "string") {
    return { ok: false, errors: [{ field: "customSymbols", message: "Expected text." }] };
  }
  return {
    ok: true,
    config: {
      length: input.length,
      uppercase,
      lowercase,
      numbers,
      symbols,
      customSymbols,
      excludeAmbiguous,
      excludedCharacters,
    },
  };
}

function readPolicy(input: unknown): { ok: true; policy: RandomPolicy } | { ok: false; errors: readonly FieldError[] } {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ field: "minimumLength", message: "Settings have an unexpected shape." }] };
  }
  const keys = Object.keys(input);
  if (keys.length !== POLICY_FIELDS.length || POLICY_FIELDS.some((field) => !Object.hasOwn(input, field))) {
    return { ok: false, errors: [{ field: "minimumLength", message: "Settings have an unexpected shape." }] };
  }
  const policy = {} as Record<string, number>;
  for (const field of POLICY_FIELDS) {
    const value = input[field];
    if (typeof value !== "number" || !Number.isInteger(value)) {
      return { ok: false, errors: [{ field, message: "Enter a whole number." }] };
    }
    policy[field] = value;
  }
  return { ok: true, policy: policy as RandomPolicy };
}

export function validateLegacyRandom(input: unknown): RandomValidation {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ field: "length", message: "Settings must be an object." }] };
  }
  const fields = readRandomFields(input, LEGACY_RANDOM_FIELDS);
  if (!fields.ok) {
    return fields;
  }
  return semanticRandom({ ...fields.config, policy: defaultPolicyFor(fields.config) });
}

export function validateRandomConfig(input: unknown): RandomValidation {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ field: "length", message: "Settings must be an object." }] };
  }
  const fields = readRandomFields(input, RANDOM_FIELDS);
  if (!fields.ok) {
    return fields;
  }
  const policy = readPolicy(input.policy);
  if (!policy.ok) {
    return policy;
  }
  return semanticRandom({ ...fields.config, policy: policy.policy });
}

function readInteger(value: string, field: ConfigField, minimum: number, maximum: number): number | FieldError {
  const text = value.trim();
  if (!/^[0-9]+$/.test(text)) {
    return { field, message: `Enter a whole number from ${minimum} to ${maximum}.` };
  }
  const parsed = Number(text);
  if (parsed < minimum || parsed > maximum) {
    return { field, message: `Enter a whole number from ${minimum} to ${maximum}.` };
  }
  return parsed;
}

export function validateMemorableConfig(
  input: unknown,
): { ok: true; config: MemorableConfig } | { ok: false; errors: FieldError[] } {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ field: "wordCount", message: "Memorable settings must be an object." }] };
  }
  if (typeof input.wordCount !== "number" || !Number.isInteger(input.wordCount)) {
    return { ok: false, errors: [{ field: "wordCount", message: "Enter a whole number from 3 to 8." }] };
  }
  if (typeof input.capitalize !== "boolean" || typeof input.useFullWords !== "boolean") {
    return { ok: false, errors: [{ field: "wordCount", message: "Expected a boolean." }] };
  }
  if (typeof input.separator !== "string") {
    return { ok: false, errors: [{ field: "separator", message: "Choose a separator." }] };
  }
  const separator = input.separator;
  const config: MemorableConfig = {
    wordCount: input.wordCount,
    capitalize: input.capitalize,
    useFullWords: input.useFullWords,
    separator,
  };
  const errors: FieldError[] = [];
  if (config.wordCount < MIN_WORD_COUNT || config.wordCount > MAX_WORD_COUNT) {
    errors.push({ field: "wordCount", message: "Enter a whole number from 3 to 8." });
  }
  const separatorError = memorableSeparatorError(separator, config.useFullWords);
  if (separatorError) {
    errors.push({ field: "separator", message: separatorError });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, config: Object.freeze(config) };
}

export function validatePinConfig(
  input: unknown,
): { ok: true; config: PinConfig } | { ok: false; errors: FieldError[] } {
  if (!isRecord(input) || typeof input.length !== "number" || !Number.isInteger(input.length)) {
    return { ok: false, errors: [{ field: "pinLength", message: "Enter a whole number from 4 to 12." }] };
  }
  if (input.length < MIN_PIN_LENGTH || input.length > MAX_PIN_LENGTH) {
    return { ok: false, errors: [{ field: "pinLength", message: "Enter a whole number from 4 to 12." }] };
  }
  return { ok: true, config: Object.freeze({ length: input.length }) };
}

function isPasswordType(value: unknown): value is PasswordType {
  return value === "random" || value === "memorable" || value === "pin";
}

export function validateConfig(input: unknown): ValidationResult {
  if (!isRecord(input)) {
    return { ok: false, errors: [{ field: "type", message: "Settings must be an object." }] };
  }
  if (!isPasswordType(input.type)) {
    return { ok: false, errors: [{ field: "type", message: "Choose Random, Memorable, or PIN." }] };
  }
  const random = validateRandomConfig(input.random);
  const memorable = validateMemorableConfig(input.memorable);
  const pin = validatePinConfig(input.pin);
  const errors = [
    ...(random.ok ? [] : random.errors),
    ...(memorable.ok ? [] : memorable.errors),
    ...(pin.ok ? [] : pin.errors),
  ];
  if (!random.ok || !memorable.ok || !pin.ok) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    config: Object.freeze({
      type: input.type,
      random: random.config,
      memorable: memorable.config,
      pin: pin.config,
    }),
  };
}

function readDraftPolicy(
  draft: PasswordDraft["random"],
  length: number,
): { policy: RandomPolicy; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const minimumLength = readInteger(draft.minimumLength, "minimumLength", MIN_LENGTH, MAX_LENGTH);
  const maximumLength = readInteger(draft.maximumLength, "maximumLength", MIN_LENGTH, MAX_LENGTH);
  const upperBound = Number.isInteger(length) ? length : MAX_LENGTH;
  const minimumUppercase = readInteger(draft.minimumUppercase, "minimumUppercase", 0, upperBound);
  const minimumLowercase = readInteger(draft.minimumLowercase, "minimumLowercase", 0, upperBound);
  const minimumDigits = readInteger(draft.minimumDigits, "minimumDigits", 0, upperBound);
  const minimumSymbols = readInteger(draft.minimumSymbols, "minimumSymbols", 0, upperBound);
  for (const value of [
    minimumLength,
    maximumLength,
    minimumUppercase,
    minimumLowercase,
    minimumDigits,
    minimumSymbols,
  ]) {
    if (typeof value !== "number") {
      errors.push(value);
    }
  }
  return {
    errors,
    policy: {
      minimumLength: typeof minimumLength === "number" ? minimumLength : MIN_LENGTH,
      maximumLength: typeof maximumLength === "number" ? maximumLength : MAX_LENGTH,
      minimumUppercase: typeof minimumUppercase === "number" ? minimumUppercase : 0,
      minimumLowercase: typeof minimumLowercase === "number" ? minimumLowercase : 0,
      minimumDigits: typeof minimumDigits === "number" ? minimumDigits : 0,
      minimumSymbols: typeof minimumSymbols === "number" ? minimumSymbols : 0,
    },
  };
}

export function validateDraft(
  draft: PasswordDraft,
  fallback: PasswordConfig = createDefaultConfig(),
): ValidationResult {
  const length = readInteger(draft.random.length, "length", MIN_LENGTH, MAX_LENGTH);
  const wordCount = readInteger(draft.memorable.wordCount, "wordCount", MIN_WORD_COUNT, MAX_WORD_COUNT);
  const pinLength = readInteger(draft.pin.length, "pinLength", MIN_PIN_LENGTH, MAX_PIN_LENGTH);
  const draftPolicy = readDraftPolicy(draft.random, typeof length === "number" ? length : MAX_LENGTH);
  const randomErrors: FieldError[] = [];
  if (typeof length !== "number") {
    randomErrors.push(length);
  }
  randomErrors.push(...draftPolicy.errors);

  const random = semanticRandom({
    length: typeof length === "number" ? length : MIN_LENGTH,
    uppercase: draft.random.uppercase,
    lowercase: draft.random.lowercase,
    numbers: draft.random.numbers,
    symbols: draft.random.symbols,
    customSymbols: draft.random.customSymbols,
    excludeAmbiguous: draft.random.excludeAmbiguous,
    excludedCharacters: draft.random.excludedCharacters,
    policy: draftPolicy.policy,
  });
  if (!random.ok) {
    for (const error of random.errors) {
      if (error.field !== "length" || typeof length === "number") {
        if (!randomErrors.some((existing) => existing.field === error.field)) {
          randomErrors.push(error);
        }
      }
    }
  }

  const memorableErrors: FieldError[] = [];
  if (typeof wordCount !== "number") {
    memorableErrors.push(wordCount);
  }
  const memorableInput: MemorableConfig = {
    wordCount: typeof wordCount === "number" ? wordCount : MIN_WORD_COUNT,
    capitalize: draft.memorable.capitalize,
    useFullWords: draft.memorable.useFullWords,
    separator: draft.memorable.separator,
  };
  const separatorError = memorableSeparatorError(memorableInput.separator, memorableInput.useFullWords);
  if (separatorError) {
    memorableErrors.push({ field: "separator", message: separatorError });
  }

  const pinErrors: FieldError[] = [];
  if (typeof pinLength !== "number") {
    pinErrors.push(pinLength);
  }

  const activeErrors =
    draft.type === "random" ? randomErrors : draft.type === "memorable" ? memorableErrors : pinErrors;
  if (activeErrors.length > 0) {
    return { ok: false, errors: activeErrors };
  }

  return {
    ok: true,
    config: Object.freeze({
      type: draft.type,
      random: random.ok && randomErrors.length === 0 ? random.config : fallback.random,
      memorable: memorableErrors.length === 0 ? Object.freeze(memorableInput) : fallback.memorable,
      pin: pinErrors.length === 0 ? Object.freeze({ length: pinLength as number }) : fallback.pin,
    }),
  };
}

export function fieldError(errors: readonly FieldError[], field: ConfigField): string | undefined {
  return errors.find((error) => error.field === field)?.message;
}

const SECRET_KEYS = new Set([
  "password",
  "passwords",
  "secret",
  "secrets",
  "token",
  "tokens",
  "jwt",
  "jwts",
  "key",
  "keys",
]);

export function containsSecretField(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== "object") {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((entry) => containsSecretField(entry, depth + 1));
  }
  return Object.entries(value).some(([key, entry]) => SECRET_KEYS.has(key) || containsSecretField(entry, depth + 1));
}

function documentShape(parsed: Record<string, unknown>): boolean {
  const keys = Object.keys(parsed);
  return keys.length === 2 && Object.hasOwn(parsed, "version") && Object.hasOwn(parsed, "config");
}

function migrateV2Config(input: unknown): ValidationResult {
  if (!isRecord(input) || !isPasswordType(input.type)) {
    return { ok: false, errors: [{ field: "type", message: "Choose Random, Memorable, or PIN." }] };
  }
  const random = validateLegacyRandom(input.random);
  const memorable = validateMemorableConfig(input.memorable);
  const pin = validatePinConfig(input.pin);
  if (!random.ok || !memorable.ok || !pin.ok) {
    return {
      ok: false,
      errors: [
        ...(random.ok ? [] : random.errors),
        ...(memorable.ok ? [] : memorable.errors),
        ...(pin.ok ? [] : pin.errors),
      ],
    };
  }
  return validateConfig({
    type: input.type,
    random: random.config,
    memorable: memorable.config,
    pin: pin.config,
  });
}

export function migrateLegacyConfig(random: RandomConfig): PasswordConfig {
  return Object.freeze({
    type: "random",
    random,
    memorable: createDefaultMemorable(),
    pin: createDefaultPin(),
  });
}

export function parseStoredConfig(raw: unknown): LoadResult {
  if (raw === undefined || raw === null) {
    return { status: "missing" };
  }
  if (typeof raw !== "string") {
    return { status: "corrupt" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "corrupt" };
  }

  if (!isRecord(parsed)) {
    return { status: "corrupt" };
  }

  if (typeof parsed.version === "number" && Number.isInteger(parsed.version) && !KNOWN_VERSIONS.has(parsed.version)) {
    return { status: "unsupported-version" };
  }

  if (containsSecretField(parsed) || !documentShape(parsed)) {
    return { status: "corrupt" };
  }

  if (typeof parsed.version !== "number" || !Number.isInteger(parsed.version)) {
    return { status: "corrupt" };
  }

  if (!KNOWN_VERSIONS.has(parsed.version)) {
    return { status: "unsupported-version" };
  }

  if (parsed.version === 1) {
    const legacy = validateLegacyRandom(parsed.config);
    if (!legacy.ok) {
      return { status: "corrupt" };
    }
    return { status: "legacy", config: migrateLegacyConfig(legacy.config) };
  }

  if (parsed.version === 2) {
    const migrated = migrateV2Config(parsed.config);
    if (!migrated.ok) {
      return { status: "corrupt" };
    }
    return { status: "legacy", config: migrated.config };
  }

  const validated = validateConfig(parsed.config);
  if (!validated.ok) {
    return { status: "corrupt" };
  }
  return { status: "valid", config: validated.config };
}

export function serializeConfig(config: PasswordConfig): string {
  const validated = validateConfig(config);
  if (!validated.ok) {
    throw new Error("Refusing to store invalid settings.");
  }

  return JSON.stringify({
    version: CONFIG_VERSION,
    config: validated.config,
  });
}

export type QuickPasswordDecision = { action: "copy"; config: PasswordConfig } | { action: "abort"; message: string };

export function quickPasswordDecision(state: LoadResult): QuickPasswordDecision {
  if (state.status === "valid" || state.status === "legacy") {
    return { action: "copy", config: state.config };
  }
  if (state.status === "missing") {
    return { action: "copy", config: createDefaultConfig() };
  }
  if (state.status === "corrupt") {
    return { action: "abort", message: "Saved settings are unreadable." };
  }
  return { action: "abort", message: "Saved settings use an unsupported version." };
}

export type InteractiveRecovery = {
  config: PasswordConfig;
  warning: string | null;
  persistDefaults: boolean;
};

export function interactiveRecovery(state: LoadResult): InteractiveRecovery {
  if (state.status === "valid" || state.status === "legacy") {
    return { config: state.config, warning: null, persistDefaults: false };
  }
  if (state.status === "missing") {
    return { config: createDefaultConfig(), warning: null, persistDefaults: false };
  }
  if (state.status === "corrupt") {
    return {
      config: createDefaultConfig(),
      warning: "Saved settings were unreadable. Defaults restored.",
      persistDefaults: true,
    };
  }
  return {
    config: createDefaultConfig(),
    warning: "Saved settings use an unsupported version. Defaults are shown until you change them.",
    persistDefaults: false,
  };
}
