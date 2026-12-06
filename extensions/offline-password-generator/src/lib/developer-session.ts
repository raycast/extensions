import { randomBytes as cryptoRandomBytes } from "node:crypto";
import { APPLICATION_SECRET_NOTE, generateApplicationSecret } from "./app-secret";
import { AES_KEY_NOTE, generateAesKey } from "./aes-key";
import { type ByteSource } from "./bytes";
import {
  applicationByteLength,
  applicationDefaultBytes,
  applicationMinimumBytes,
  createDefaultDeveloperSettings,
  tokenByteLength,
  validateDeveloperSettings,
  type AesBits,
  type ApplicationPreset,
  type DeveloperKind,
  type DeveloperSettings,
  type TokenSize,
  type UuidVersion,
} from "./developer-settings";
import { encodeBytes } from "./encoding";
import { formatSecret, formatSecretBatch } from "./format-secret";
import { generateToken, TOKEN_NOTE } from "./secret-token";
import {
  formatUuid,
  generateUuid,
  readUuidTimestamp,
  UUID_NOTE,
  UUID_V7_TIMESTAMP_NOTE,
  uuidRandomEntropyBits,
} from "./uuid";

export type BytePresentationPatch = {
  encoding?: DeveloperSettings["tokenMode"]["encoding"];
  hexUppercase?: boolean;
  base64Padding?: boolean;
  format?: DeveloperSettings["tokenMode"]["format"];
  variableName?: string;
};

export type UuidPresentationPatch = {
  uppercase?: boolean;
  hyphens?: boolean;
  braces?: boolean;
  format?: DeveloperSettings["uuidMode"]["format"];
  variableName?: string;
};

export type DeveloperMaterials = {
  tokenMode: Buffer[];
  uuidMode: Buffer[];
  aesMode: Buffer[];
  applicationMode: Buffer[];
};

export type DeveloperSession = {
  settings: DeveloperSettings;
  materials: DeveloperMaterials;
  generation: number;
};

export type PresentedSecret = {
  kind: DeveloperKind;
  rawEncoded: string;
  formatted: string;
  byteLength: number;
  entropyBits: number;
  encodedLength: number;
  formattedLength: number;
  timestampMs: number | null;
  note: string;
};

export function createDeveloperSession(
  settings: DeveloperSettings = createDefaultDeveloperSettings(),
  source: ByteSource = cryptoRandomBytes,
  now: () => number = Date.now,
): DeveloperSession {
  const validated = validateDeveloperSettings(settings);
  if (!validated.ok) {
    throw new Error("Could not generate a secret.");
  }
  return {
    settings: validated.settings,
    materials: drawAll(validated.settings, source, now),
    generation: 1,
  };
}

export function selectDeveloperKind(session: DeveloperSession, kind: DeveloperKind): DeveloperSession {
  if (session.settings.kind === kind) {
    return session;
  }
  return { ...session, settings: { ...session.settings, kind } };
}

export function updateTokenPresentation(session: DeveloperSession, patch: BytePresentationPatch): DeveloperSession {
  return replaceSettings(session, {
    ...session.settings,
    tokenMode: { ...session.settings.tokenMode, ...patch },
  });
}

export function updateAesPresentation(session: DeveloperSession, patch: BytePresentationPatch): DeveloperSession {
  return replaceSettings(session, {
    ...session.settings,
    aesMode: { ...session.settings.aesMode, ...patch },
  });
}

export function updateApplicationPresentation(
  session: DeveloperSession,
  patch: BytePresentationPatch,
): DeveloperSession {
  return replaceSettings(session, {
    ...session.settings,
    applicationMode: { ...session.settings.applicationMode, ...patch },
  });
}

export function updateUuidPresentation(session: DeveloperSession, patch: UuidPresentationPatch): DeveloperSession {
  return replaceSettings(session, {
    ...session.settings,
    uuidMode: { ...session.settings.uuidMode, ...patch },
  });
}

export function updateTokenSize(
  session: DeveloperSession,
  size: TokenSize,
  source: ByteSource = cryptoRandomBytes,
): DeveloperSession {
  return regenerateMode(
    session,
    source,
    Date.now,
    { ...session.settings, tokenMode: { ...session.settings.tokenMode, size } },
    "token",
  );
}

export function updateTokenCustomBytes(
  session: DeveloperSession,
  customBytes: number,
  source: ByteSource = cryptoRandomBytes,
): DeveloperSession {
  return regenerateMode(
    session,
    source,
    Date.now,
    { ...session.settings, tokenMode: { ...session.settings.tokenMode, size: "custom", customBytes } },
    "token",
  );
}

export function updateUuidVersion(
  session: DeveloperSession,
  version: UuidVersion,
  source: ByteSource = cryptoRandomBytes,
  now: () => number = Date.now,
): DeveloperSession {
  return regenerateMode(
    session,
    source,
    now,
    { ...session.settings, uuidMode: { ...session.settings.uuidMode, version } },
    "uuid",
  );
}

export function updateAesBits(
  session: DeveloperSession,
  bits: AesBits,
  source: ByteSource = cryptoRandomBytes,
): DeveloperSession {
  return regenerateMode(
    session,
    source,
    Date.now,
    { ...session.settings, aesMode: { ...session.settings.aesMode, bits } },
    "aes",
  );
}

export function updateApplicationPreset(
  session: DeveloperSession,
  preset: ApplicationPreset,
  source: ByteSource = cryptoRandomBytes,
): DeveloperSession {
  const current = session.settings.applicationMode.bytes;
  const bytes = current < applicationMinimumBytes(preset) ? applicationDefaultBytes(preset) : current;
  return regenerateMode(
    session,
    source,
    Date.now,
    { ...session.settings, applicationMode: { ...session.settings.applicationMode, preset, bytes } },
    "application",
  );
}

export function updateApplicationBytes(
  session: DeveloperSession,
  bytes: number,
  source: ByteSource = cryptoRandomBytes,
): DeveloperSession {
  return regenerateMode(
    session,
    source,
    Date.now,
    { ...session.settings, applicationMode: { ...session.settings.applicationMode, bytes } },
    "application",
  );
}

export function updateBatchSize(
  session: DeveloperSession,
  batchSize: number,
  source: ByteSource = cryptoRandomBytes,
  now: () => number = Date.now,
): DeveloperSession {
  const kind = session.settings.kind;
  if (kind === "token") {
    return regenerateMode(
      session,
      source,
      now,
      { ...session.settings, tokenMode: { ...session.settings.tokenMode, batchSize } },
      kind,
    );
  }
  if (kind === "uuid") {
    return regenerateMode(
      session,
      source,
      now,
      { ...session.settings, uuidMode: { ...session.settings.uuidMode, batchSize } },
      kind,
    );
  }
  if (kind === "aes") {
    return regenerateMode(
      session,
      source,
      now,
      { ...session.settings, aesMode: { ...session.settings.aesMode, batchSize } },
      kind,
    );
  }
  return regenerateMode(
    session,
    source,
    now,
    { ...session.settings, applicationMode: { ...session.settings.applicationMode, batchSize } },
    kind,
  );
}

export function regenerateDeveloperSecret(
  session: DeveloperSession,
  index: number,
  source: ByteSource = cryptoRandomBytes,
  now: () => number = Date.now,
): DeveloperSession {
  const key = materialKey(session.settings.kind);
  const current = session.materials[key];
  if (!Number.isInteger(index) || index < 0 || index >= current.length) {
    throw new Error("Could not generate a secret.");
  }
  const replacement = drawOne(session.settings, session.settings.kind, source, now);
  const next = current.map((buffer, item) => (item === index ? replacement : buffer));
  return { ...session, materials: { ...session.materials, [key]: next }, generation: session.generation + 1 };
}

export function regenerateActiveKind(
  session: DeveloperSession,
  source: ByteSource = cryptoRandomBytes,
  now: () => number = Date.now,
): DeveloperSession {
  return regenerateMode(session, source, now, session.settings, session.settings.kind);
}

export function presentDeveloperSecret(session: DeveloperSession, index: number): PresentedSecret | null {
  const kind = session.settings.kind;
  const buffer = session.materials[materialKey(kind)][index];
  if (buffer === undefined) {
    return null;
  }
  if (kind === "uuid") {
    const settings = session.settings.uuidMode;
    const rawEncoded = formatUuid(buffer, settings);
    const formatted = formatSecret(rawEncoded, settings.format, settings.variableName);
    const entropyBits = uuidRandomEntropyBits(buffer);
    if (!formatted.ok || entropyBits === null) {
      return null;
    }
    const timestampMs = readUuidTimestamp(buffer);
    return {
      kind,
      rawEncoded,
      formatted: formatted.text,
      byteLength: buffer.length,
      entropyBits,
      encodedLength: rawEncoded.length,
      formattedLength: formatted.text.length,
      timestampMs,
      note: timestampMs === null ? UUID_NOTE : `${UUID_NOTE} ${UUID_V7_TIMESTAMP_NOTE}`,
    };
  }
  const settings =
    kind === "token"
      ? session.settings.tokenMode
      : kind === "aes"
        ? session.settings.aesMode
        : session.settings.applicationMode;
  const rawEncoded = encodeBytes(buffer, settings);
  const formatted = formatSecret(rawEncoded, settings.format, settings.variableName);
  if (!formatted.ok) {
    return null;
  }
  return {
    kind,
    rawEncoded,
    formatted: formatted.text,
    byteLength: buffer.length,
    entropyBits: buffer.length * 8,
    encodedLength: rawEncoded.length,
    formattedLength: formatted.text.length,
    timestampMs: null,
    note: kind === "aes" ? AES_KEY_NOTE : kind === "application" ? APPLICATION_SECRET_NOTE : TOKEN_NOTE,
  };
}

export function presentDeveloperBatch(session: DeveloperSession): string | null {
  const kind = session.settings.kind;
  const count = session.materials[materialKey(kind)].length;
  const values: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const presented = presentDeveloperSecret(session, index);
    if (presented === null) {
      return null;
    }
    values.push(presented.rawEncoded);
  }
  const mode =
    kind === "uuid"
      ? session.settings.uuidMode
      : kind === "aes"
        ? session.settings.aesMode
        : kind === "application"
          ? session.settings.applicationMode
          : session.settings.tokenMode;
  const formatted = formatSecretBatch(values, mode.format, mode.variableName);
  return formatted.ok ? formatted.text : null;
}

function replaceSettings(session: DeveloperSession, settings: DeveloperSettings): DeveloperSession {
  const validated = validateDeveloperSettings(settings);
  if (!validated.ok) {
    return session;
  }
  return { ...session, settings: validated.settings };
}

function regenerateMode(
  session: DeveloperSession,
  source: ByteSource,
  now: () => number,
  settings: DeveloperSettings,
  kind: DeveloperKind,
): DeveloperSession {
  const validated = validateDeveloperSettings(settings);
  if (!validated.ok) {
    throw new Error("Could not generate a secret.");
  }
  const key = materialKey(kind);
  return {
    settings: validated.settings,
    materials: {
      ...session.materials,
      [key]: drawList(validated.settings, kind, source, now),
    },
    generation: session.generation + 1,
  };
}

function drawAll(settings: DeveloperSettings, source: ByteSource, now: () => number): DeveloperMaterials {
  return {
    tokenMode: drawList(settings, "token", source, now),
    uuidMode: drawList(settings, "uuid", source, now),
    aesMode: drawList(settings, "aes", source, now),
    applicationMode: drawList(settings, "application", source, now),
  };
}

function drawList(settings: DeveloperSettings, kind: DeveloperKind, source: ByteSource, now: () => number): Buffer[] {
  const count =
    kind === "token"
      ? settings.tokenMode.batchSize
      : kind === "uuid"
        ? settings.uuidMode.batchSize
        : kind === "aes"
          ? settings.aesMode.batchSize
          : settings.applicationMode.batchSize;
  return Array.from({ length: count }, () => drawOne(settings, kind, source, now));
}

function drawOne(settings: DeveloperSettings, kind: DeveloperKind, source: ByteSource, now: () => number): Buffer {
  if (kind === "uuid") {
    return generateUuid(settings.uuidMode.version, source, settings.uuidMode.version === "v7" ? now() : 0);
  }
  if (kind === "aes") {
    return generateAesKey(settings.aesMode.bits, source).bytes;
  }
  if (kind === "application") {
    const length = applicationByteLength(settings.applicationMode.preset, settings.applicationMode.bytes);
    if (length === null) {
      throw new Error("Could not generate a secret.");
    }
    return generateApplicationSecret(settings.applicationMode.preset, length, source).bytes;
  }
  const length = tokenByteLength(settings.tokenMode.size, settings.tokenMode.customBytes);
  if (length === null) {
    throw new Error("Could not generate a secret.");
  }
  return generateToken(length, source).bytes;
}

function materialKey(kind: DeveloperKind): keyof DeveloperMaterials {
  if (kind === "token") {
    return "tokenMode";
  }
  if (kind === "uuid") {
    return "uuidMode";
  }
  if (kind === "aes") {
    return "aesMode";
  }
  return "applicationMode";
}
