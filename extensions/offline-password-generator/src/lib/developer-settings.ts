import { type ByteEncoding } from "./encoding";
import { type SecretFormat } from "./format-secret";

export const DEVELOPER_DOCUMENT_VERSION = 1;
export const DEVELOPER_STORAGE_KEY = "password-generator:developer";
export const TOKEN_BIT_PRESETS = [128, 192, 256, 384, 512] as const;
export const AES_BIT_PRESETS = [128, 192, 256] as const;
export const MIN_TOKEN_BYTES = 16;
export const MAX_TOKEN_BYTES = 128;
export const MIN_BATCH_SIZE = 1;
export const MAX_BATCH_SIZE = 20;
export const APPLICATION_PRESETS = [
  "general",
  "api",
  "hmac-sha256",
  "hmac-sha384",
  "hmac-sha512",
  "session",
  "webhook",
  "env",
  "csrf",
  "custom",
] as const;

export type TokenBits = (typeof TOKEN_BIT_PRESETS)[number];
export type TokenSize = TokenBits | "custom";
export type AesBits = (typeof AES_BIT_PRESETS)[number];
export type ApplicationPreset = (typeof APPLICATION_PRESETS)[number];
export type DeveloperKind = "token" | "uuid" | "aes" | "application";
export type UuidVersion = "v4" | "v7";

export type TokenModeSettings = {
  size: TokenSize;
  customBytes: number;
  encoding: ByteEncoding;
  hexUppercase: boolean;
  base64Padding: boolean;
  format: SecretFormat;
  variableName: string;
  batchSize: number;
};

export type UuidModeSettings = {
  version: UuidVersion;
  uppercase: boolean;
  hyphens: boolean;
  braces: boolean;
  format: SecretFormat;
  variableName: string;
  batchSize: number;
};

export type AesModeSettings = {
  bits: AesBits;
  encoding: ByteEncoding;
  hexUppercase: boolean;
  base64Padding: boolean;
  format: SecretFormat;
  variableName: string;
  batchSize: number;
};

export type ApplicationModeSettings = {
  preset: ApplicationPreset;
  bytes: number;
  encoding: ByteEncoding;
  hexUppercase: boolean;
  base64Padding: boolean;
  format: SecretFormat;
  variableName: string;
  batchSize: number;
};

export type DeveloperSettings = {
  kind: DeveloperKind;
  tokenMode: TokenModeSettings;
  uuidMode: UuidModeSettings;
  aesMode: AesModeSettings;
  applicationMode: ApplicationModeSettings;
};

const TOKEN_KEYS = [
  "size",
  "customBytes",
  "encoding",
  "hexUppercase",
  "base64Padding",
  "format",
  "variableName",
  "batchSize",
] as const;
const UUID_KEYS = ["version", "uppercase", "hyphens", "braces", "format", "variableName", "batchSize"] as const;
const AES_KEYS = ["bits", "encoding", "hexUppercase", "base64Padding", "format", "variableName", "batchSize"] as const;
const APPLICATION_KEYS = [
  "preset",
  "bytes",
  "encoding",
  "hexUppercase",
  "base64Padding",
  "format",
  "variableName",
  "batchSize",
] as const;
const SETTINGS_KEYS = ["kind", "tokenMode", "uuidMode", "aesMode", "applicationMode"] as const;
const ENCODINGS = new Set<ByteEncoding>(["hex", "base64", "base64url"]);
const FORMATS = new Set<SecretFormat>(["plain", "json", "yaml", "env", "shell"]);
const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u;

export function applicationMinimumBytes(preset: ApplicationPreset): number {
  switch (preset) {
    case "hmac-sha256":
      return 32;
    case "hmac-sha384":
      return 48;
    case "hmac-sha512":
      return 64;
    case "general":
    case "api":
    case "session":
    case "webhook":
    case "env":
    case "csrf":
    case "custom":
      return 16;
  }
}

export function applicationDefaultBytes(preset: ApplicationPreset): number {
  const minimum = applicationMinimumBytes(preset);
  return minimum === MIN_TOKEN_BYTES ? 32 : minimum;
}

export function tokenByteLength(size: TokenSize, customBytes: number): number | null {
  if (size === "custom") {
    return integerInRange(customBytes, MIN_TOKEN_BYTES, MAX_TOKEN_BYTES);
  }
  if (!isTokenBits(size)) {
    return null;
  }
  return size / 8;
}

export function aesByteLength(bits: AesBits): number | null {
  if (!isAesBits(bits)) {
    return null;
  }
  return bits / 8;
}

export function applicationByteLength(preset: ApplicationPreset, bytes: number): number | null {
  if (!isApplicationPreset(preset)) {
    return null;
  }
  return integerInRange(bytes, applicationMinimumBytes(preset), MAX_TOKEN_BYTES);
}

export function createDefaultDeveloperSettings(): DeveloperSettings {
  return {
    kind: "token",
    tokenMode: {
      size: 256,
      customBytes: 32,
      encoding: "hex",
      hexUppercase: false,
      base64Padding: true,
      format: "plain",
      variableName: "TOKEN",
      batchSize: 1,
    },
    uuidMode: {
      version: "v4",
      uppercase: false,
      hyphens: true,
      braces: false,
      format: "plain",
      variableName: "UUID",
      batchSize: 1,
    },
    aesMode: {
      bits: 256,
      encoding: "base64",
      hexUppercase: false,
      base64Padding: true,
      format: "plain",
      variableName: "AES_KEY",
      batchSize: 1,
    },
    applicationMode: {
      preset: "general",
      bytes: 32,
      encoding: "base64url",
      hexUppercase: false,
      base64Padding: false,
      format: "plain",
      variableName: "APP_SECRET",
      batchSize: 1,
    },
  };
}

export function validateDeveloperSettings(input: unknown): { ok: true; settings: DeveloperSettings } | { ok: false } {
  if (!isRecord(input) || !exactKeys(input, SETTINGS_KEYS) || !isKind(input.kind)) {
    return { ok: false };
  }
  const tokenMode = validateTokenMode(input.tokenMode);
  const uuidMode = validateUuidMode(input.uuidMode);
  const aesMode = validateAesMode(input.aesMode);
  const applicationMode = validateApplicationMode(input.applicationMode);
  if (!tokenMode || !uuidMode || !aesMode || !applicationMode) {
    return { ok: false };
  }
  return {
    ok: true,
    settings: {
      kind: input.kind,
      tokenMode,
      uuidMode,
      aesMode,
      applicationMode,
    },
  };
}

export function nextDeveloperSize(settings: DeveloperSettings, direction: -1 | 1): DeveloperSettings | null {
  if (settings.kind === "uuid") {
    return null;
  }
  if (settings.kind === "token") {
    const next = nextTokenMode(settings.tokenMode, direction);
    return next === null ? null : { ...settings, tokenMode: next };
  }
  if (settings.kind === "aes") {
    const next = stepPreset(AES_BIT_PRESETS, settings.aesMode.bits, direction);
    return next === null ? null : { ...settings, aesMode: { ...settings.aesMode, bits: next } };
  }
  const minimum = applicationMinimumBytes(settings.applicationMode.preset);
  const bytes = settings.applicationMode.bytes + direction;
  if (bytes < minimum || bytes > MAX_TOKEN_BYTES) {
    return null;
  }
  return { ...settings, applicationMode: { ...settings.applicationMode, bytes } };
}

function nextTokenMode(settings: TokenModeSettings, direction: -1 | 1): TokenModeSettings | null {
  if (settings.size === "custom") {
    const customBytes = settings.customBytes + direction;
    if (customBytes < MIN_TOKEN_BYTES || customBytes > MAX_TOKEN_BYTES) {
      return null;
    }
    return { ...settings, customBytes };
  }
  const size = stepPreset(TOKEN_BIT_PRESETS, settings.size, direction);
  return size === null ? null : { ...settings, size };
}

function stepPreset<T extends number>(values: readonly T[], current: T, direction: -1 | 1): T | null {
  const index = values.indexOf(current);
  const next = values[index + direction];
  return next === undefined ? null : next;
}

function validateTokenMode(input: unknown): TokenModeSettings | null {
  if (!isRecord(input) || !exactKeys(input, TOKEN_KEYS)) {
    return null;
  }
  const presentation = readPresentation(input);
  const customBytes = integerInRange(input.customBytes, MIN_TOKEN_BYTES, MAX_TOKEN_BYTES);
  if (presentation === null || customBytes === null) {
    return null;
  }
  if (input.size !== "custom" && !isTokenBits(input.size)) {
    return null;
  }
  return { size: input.size, customBytes, ...presentation };
}

function validateUuidMode(input: unknown): UuidModeSettings | null {
  if (!isRecord(input) || !exactKeys(input, UUID_KEYS)) {
    return null;
  }
  if (input.version !== "v4" && input.version !== "v7") {
    return null;
  }
  if (typeof input.uppercase !== "boolean" || typeof input.hyphens !== "boolean" || typeof input.braces !== "boolean") {
    return null;
  }
  const shared = sharedTail(input);
  if (shared === null) {
    return null;
  }
  return {
    version: input.version,
    uppercase: input.uppercase,
    hyphens: input.hyphens,
    braces: input.braces,
    format: shared.format,
    variableName: shared.variableName,
    batchSize: shared.batchSize,
  };
}

function validateAesMode(input: unknown): AesModeSettings | null {
  if (!isRecord(input) || !exactKeys(input, AES_KEYS) || !isAesBits(input.bits)) {
    return null;
  }
  const presentation = readPresentation(input);
  if (presentation === null) {
    return null;
  }
  return { bits: input.bits, ...presentation };
}

function validateApplicationMode(input: unknown): ApplicationModeSettings | null {
  if (!isRecord(input) || !exactKeys(input, APPLICATION_KEYS) || !isApplicationPreset(input.preset)) {
    return null;
  }
  const presentation = readPresentation(input);
  const bytes = applicationByteLength(input.preset, input.bytes as number);
  if (presentation === null || bytes === null) {
    return null;
  }
  return { preset: input.preset, bytes, ...presentation };
}

function readPresentation(input: Record<string, unknown>): {
  encoding: ByteEncoding;
  hexUppercase: boolean;
  base64Padding: boolean;
  format: SecretFormat;
  variableName: string;
  batchSize: number;
} | null {
  if (
    !isEncoding(input.encoding) ||
    typeof input.hexUppercase !== "boolean" ||
    typeof input.base64Padding !== "boolean"
  ) {
    return null;
  }
  const shared = sharedTail(input);
  if (shared === null) {
    return null;
  }
  return {
    encoding: input.encoding,
    hexUppercase: input.hexUppercase,
    base64Padding: input.base64Padding,
    format: shared.format,
    variableName: shared.variableName,
    batchSize: shared.batchSize,
  };
}

function sharedTail(
  input: Record<string, unknown>,
): { format: SecretFormat; variableName: string; batchSize: number } | null {
  if (!isFormat(input.format) || typeof input.variableName !== "string" || !VARIABLE_NAME.test(input.variableName)) {
    return null;
  }
  const batchSize = integerInRange(input.batchSize, MIN_BATCH_SIZE, MAX_BATCH_SIZE);
  if (batchSize === null) {
    return null;
  }
  return { format: input.format, variableName: input.variableName, batchSize };
}

function integerInRange(value: unknown, minimum: number, maximum: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum) {
    return null;
  }
  return value;
}

function exactKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(input);
  return actual.length === keys.length && keys.every((key) => actual.includes(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isKind(value: unknown): value is DeveloperKind {
  return value === "token" || value === "uuid" || value === "aes" || value === "application";
}

function isTokenBits(value: unknown): value is TokenBits {
  return typeof value === "number" && TOKEN_BIT_PRESETS.some((bits) => bits === value);
}

function isAesBits(value: unknown): value is AesBits {
  return typeof value === "number" && AES_BIT_PRESETS.some((bits) => bits === value);
}

function isApplicationPreset(value: unknown): value is ApplicationPreset {
  return typeof value === "string" && APPLICATION_PRESETS.some((preset) => preset === value);
}

function isEncoding(value: unknown): value is ByteEncoding {
  return typeof value === "string" && ENCODINGS.has(value as ByteEncoding);
}

function isFormat(value: unknown): value is SecretFormat {
  return typeof value === "string" && FORMATS.has(value as SecretFormat);
}
