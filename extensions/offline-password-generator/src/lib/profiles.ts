import { cloneMemorable, clonePasswordConfig, clonePin, cloneRandom } from "./clone-config";
import { createDefaultConfig } from "./defaults";
import {
  MAX_LENGTH,
  MIN_LENGTH,
  type MemorableConfig,
  type PasswordConfig,
  type PasswordType,
  type PinConfig,
  type RandomConfig,
} from "./types";
import { validateMemorableConfig, validatePinConfig, validateRandomConfig } from "./validate";

export type PasswordProfile = {
  id: string;
  name: string;
  type: PasswordType;
  random?: RandomConfig;
  memorable?: MemorableConfig;
  pin?: PinConfig;
};

export type ProfileWriteResult = { ok: true; profiles: PasswordProfile[] } | { ok: false; message: string };

export const MAX_USER_PROFILES = 50;
export const PROFILE_LIMIT_MESSAGE =
  "You can save up to 50 profiles. Profiles already saved above that limit stay available.";

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeProfileName(name: string): string {
  return name.trim().toLocaleLowerCase("en-US");
}

function cloneProfile(profile: PasswordProfile): PasswordProfile {
  if (profile.type === "random" && profile.random) {
    return { id: profile.id, name: profile.name, type: "random", random: cloneRandom(profile.random) };
  }
  if (profile.type === "memorable" && profile.memorable) {
    return { id: profile.id, name: profile.name, type: "memorable", memorable: cloneMemorable(profile.memorable) };
  }
  return { id: profile.id, name: profile.name, type: "pin", pin: clonePin(profile.pin ?? { length: 6 }) };
}

function builtin(id: string, name: string, type: PasswordType, config: PasswordConfig): PasswordProfile {
  return cloneProfile(profileFromActiveMode({ ...clonePasswordConfig(config), type }, name, id));
}

const BUILTIN_PROFILES: readonly PasswordProfile[] = [
  builtin("builtin:strong-random", "Strong Random", "random", createDefaultConfig()),
  builtin(
    "builtin:long-random",
    "Long Random",
    "random",
    (() => {
      const config = createDefaultConfig();
      config.random.length = 32;
      config.random.excludeAmbiguous = true;
      return config;
    })(),
  ),
  builtin(
    "builtin:alphanumeric",
    "Alphanumeric",
    "random",
    (() => {
      const config = createDefaultConfig();
      config.random.symbols = false;
      config.random.policy = { ...config.random.policy, minimumSymbols: 0 };
      return config;
    })(),
  ),
  builtin("builtin:memorable", "Memorable", "memorable", createDefaultConfig()),
  builtin(
    "builtin:short-memorable",
    "Short Memorable",
    "memorable",
    (() => {
      const config = createDefaultConfig();
      config.memorable.wordCount = 4;
      return config;
    })(),
  ),
  builtin("builtin:pin", "PIN", "pin", createDefaultConfig()),
  builtin(
    "builtin:high-security",
    "High Security",
    "random",
    (() => {
      const config = createDefaultConfig();
      config.random.length = 32;
      config.random.excludeAmbiguous = true;
      config.random.policy = {
        minimumLength: MIN_LENGTH,
        maximumLength: MAX_LENGTH,
        minimumUppercase: 2,
        minimumLowercase: 2,
        minimumDigits: 2,
        minimumSymbols: 2,
      };
      return config;
    })(),
  ),
  builtin(
    "builtin:long-passphrase",
    "Long Passphrase",
    "memorable",
    (() => {
      const config = createDefaultConfig();
      config.memorable.wordCount = 8;
      config.memorable.capitalize = true;
      config.memorable.useFullWords = true;
      config.memorable.separator = " - ";
      return config;
    })(),
  ),
  builtin(
    "builtin:wifi-passphrase",
    "Wi-Fi Passphrase",
    "random",
    (() => {
      const config = createDefaultConfig();
      config.random.length = 24;
      config.random.symbols = false;
      config.random.excludeAmbiguous = true;
      config.random.policy = {
        minimumLength: 8,
        maximumLength: 63,
        minimumUppercase: 1,
        minimumLowercase: 1,
        minimumDigits: 1,
        minimumSymbols: 0,
      };
      return config;
    })(),
  ),
  builtin(
    "builtin:legacy-compatibility",
    "Legacy Compatibility",
    "random",
    (() => {
      const config = createDefaultConfig();
      config.random.length = 8;
      config.random.symbols = false;
      config.random.excludeAmbiguous = true;
      config.random.policy = {
        minimumLength: 8,
        maximumLength: 8,
        minimumUppercase: 1,
        minimumLowercase: 1,
        minimumDigits: 1,
        minimumSymbols: 0,
      };
      return config;
    })(),
  ),
  builtin(
    "builtin:device-pin",
    "Device PIN",
    "pin",
    (() => {
      const config = createDefaultConfig();
      config.pin.length = 4;
      return config;
    })(),
  ),
];

export function builtinProfiles(): PasswordProfile[] {
  return BUILTIN_PROFILES.map((profile) => cloneProfile(profile));
}

export function isBuiltinProfileId(id: string): boolean {
  return id.startsWith("builtin:");
}

function nameError(name: string): string | null {
  const trimmed = name.trim();
  const length = Array.from(trimmed).length;
  if (length < 1 || length > 40) {
    return "Enter a profile name from 1 to 40 characters.";
  }
  if (Array.from(trimmed).some((character) => character.charCodeAt(0) < 0x20)) {
    return "Profile names cannot include control characters.";
  }
  return null;
}

function sameName(left: string, right: string): boolean {
  return normalizeProfileName(left) === normalizeProfileName(right);
}

function nameTaken(profiles: readonly PasswordProfile[], name: string, ignoreId?: string): boolean {
  if (builtinProfiles().some((profile) => sameName(profile.name, name))) {
    return true;
  }
  return profiles.some((profile) => profile.id !== ignoreId && sameName(profile.name, name));
}

export function profileFromActiveMode(config: PasswordConfig, name: string, id: string): PasswordProfile {
  const trimmed = name.trim();
  if (config.type === "memorable") {
    return { id, name: trimmed, type: "memorable", memorable: cloneMemorable(config.memorable) };
  }
  if (config.type === "pin") {
    return { id, name: trimmed, type: "pin", pin: clonePin(config.pin) };
  }
  return { id, name: trimmed, type: "random", random: cloneRandom(config.random) };
}

export function createBlankProfile(type: PasswordType, name: string, id: string): PasswordProfile {
  const config = clonePasswordConfig(createDefaultConfig());
  config.type = type;
  return profileFromActiveMode(config, name, id);
}

export function applyProfile(config: PasswordConfig, profile: PasswordProfile): PasswordConfig {
  const next = clonePasswordConfig(config);
  if (profile.type === "random" && profile.random && profile.memorable === undefined && profile.pin === undefined) {
    next.type = "random";
    next.random = cloneRandom(profile.random);
    return next;
  }
  if (profile.type === "memorable" && profile.memorable && profile.random === undefined && profile.pin === undefined) {
    next.type = "memorable";
    next.memorable = cloneMemorable(profile.memorable);
    return next;
  }
  if (profile.type === "pin" && profile.pin && profile.random === undefined && profile.memorable === undefined) {
    next.type = "pin";
    next.pin = clonePin(profile.pin);
    return next;
  }
  throw new Error("Could not apply the profile.");
}

function modeValue(config: RandomConfig | MemorableConfig | PinConfig): string {
  return JSON.stringify(config);
}

export function findMatchingProfile(
  config: PasswordConfig,
  profiles: readonly PasswordProfile[],
): PasswordProfile | null {
  for (const profile of profiles) {
    if (profile.type !== config.type) {
      continue;
    }
    if (profile.type === "random" && profile.random && modeValue(profile.random) === modeValue(config.random)) {
      return profile;
    }
    if (
      profile.type === "memorable" &&
      profile.memorable &&
      modeValue(profile.memorable) === modeValue(config.memorable)
    ) {
      return profile;
    }
    if (profile.type === "pin" && profile.pin && modeValue(profile.pin) === modeValue(config.pin)) {
      return profile;
    }
  }
  return null;
}

export function validateProfileRecord(
  input: unknown,
): { ok: true; profile: PasswordProfile } | { ok: false; message: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, message: "This profile configuration is invalid." };
  }
  const record = input as Record<string, unknown>;
  const modeKeys = ["random", "memorable", "pin"].filter((key) => Object.hasOwn(record, key));
  const keys = Object.keys(record);
  if (
    typeof record.id !== "string" ||
    typeof record.name !== "string" ||
    (record.type !== "random" && record.type !== "memorable" && record.type !== "pin") ||
    modeKeys.length !== 1 ||
    modeKeys[0] !== record.type ||
    keys.length !== 4
  ) {
    return { ok: false, message: "This profile configuration is invalid." };
  }
  if (isBuiltinProfileId(record.id) || !USER_ID.test(record.id)) {
    return { ok: false, message: "This profile identifier is reserved or invalid." };
  }
  const naming = nameError(record.name);
  if (naming) {
    return { ok: false, message: naming };
  }
  if (record.type === "random") {
    const random = validateRandomConfig(record.random);
    if (!random.ok) {
      return { ok: false, message: "This profile configuration is invalid." };
    }
    return {
      ok: true,
      profile: { id: record.id, name: record.name.trim(), type: "random", random: cloneRandom(random.config) },
    };
  }
  if (record.type === "memorable") {
    const memorable = validateMemorableConfig(record.memorable);
    if (!memorable.ok) {
      return { ok: false, message: "This profile configuration is invalid." };
    }
    return {
      ok: true,
      profile: {
        id: record.id,
        name: record.name.trim(),
        type: "memorable",
        memorable: cloneMemorable(memorable.config),
      },
    };
  }
  const pin = validatePinConfig(record.pin);
  if (!pin.ok) {
    return { ok: false, message: "This profile configuration is invalid." };
  }
  return { ok: true, profile: { id: record.id, name: record.name.trim(), type: "pin", pin: clonePin(pin.config) } };
}

export function validateProfileList(profiles: readonly PasswordProfile[]): ProfileWriteResult {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const cloned: PasswordProfile[] = [];
  for (const profile of builtinProfiles()) {
    seenNames.add(normalizeProfileName(profile.name));
  }
  for (const profile of profiles) {
    const validated = validateProfileRecord(profile);
    if (!validated.ok) {
      return validated;
    }
    if (seenIds.has(validated.profile.id)) {
      return { ok: false, message: "Profile identifiers must be unique." };
    }
    const normalized = normalizeProfileName(validated.profile.name);
    if (seenNames.has(normalized)) {
      return { ok: false, message: `A profile named ${validated.profile.name} already exists.` };
    }
    seenIds.add(validated.profile.id);
    seenNames.add(normalized);
    cloned.push(validated.profile);
  }
  return { ok: true, profiles: cloned };
}

function rejectBuiltin(id: string): ProfileWriteResult | null {
  if (isBuiltinProfileId(id) || BUILTIN_PROFILES.some((profile) => profile.id === id)) {
    return { ok: false, message: "Built-in profiles can only be duplicated." };
  }
  return null;
}

export function acceptsProfileCount(currentCount: number, nextCount: number): boolean {
  return nextCount <= MAX_USER_PROFILES || nextCount <= currentCount;
}

export function suggestProfileCopyName(profiles: readonly PasswordProfile[], name: string): string | null {
  return copyName(profiles, name);
}

export function createUserProfile(profiles: readonly PasswordProfile[], profile: PasswordProfile): ProfileWriteResult {
  const builtin = rejectBuiltin(profile.id);
  if (builtin) {
    return builtin;
  }
  if (!acceptsProfileCount(profiles.length, profiles.length + 1)) {
    return { ok: false, message: PROFILE_LIMIT_MESSAGE };
  }
  return validateProfileList([...profiles.map(cloneProfile), profile]);
}

export function updateProfile(profiles: readonly PasswordProfile[], profile: PasswordProfile): ProfileWriteResult {
  const builtin = rejectBuiltin(profile.id);
  if (builtin || !profiles.some((item) => item.id === profile.id)) {
    return builtin ?? { ok: false, message: "That profile is no longer available." };
  }
  return validateProfileList(profiles.map((item) => (item.id === profile.id ? profile : cloneProfile(item))));
}

export function renameProfile(profiles: readonly PasswordProfile[], id: string, name: string): ProfileWriteResult {
  const current = profiles.find((profile) => profile.id === id);
  const builtin = rejectBuiltin(id);
  if (builtin || !current) {
    return builtin ?? { ok: false, message: "That profile is no longer available." };
  }
  return updateProfile(profiles, { ...cloneProfile(current), name });
}

function copyName(profiles: readonly PasswordProfile[], name: string): string | null {
  const base = name.trim();
  const candidates = [`${base} Copy`, ...Array.from({ length: 20 }, (_, index) => `${base} Copy ${index + 2}`)];
  for (const candidate of candidates) {
    if (Array.from(candidate).length <= 40 && !nameTaken(profiles, candidate)) {
      return candidate;
    }
  }
  return null;
}

export function duplicateProfile(profiles: readonly PasswordProfile[], id: string, newId: string): ProfileWriteResult {
  const source = [...builtinProfiles(), ...profiles].find((profile) => profile.id === id);
  if (!source) {
    return { ok: false, message: "That profile is no longer available." };
  }
  const name = copyName(profiles, source.name);
  if (!name) {
    return { ok: false, message: "The copied name is too long." };
  }
  const copy = cloneProfile({ ...source, id: newId, name });
  return createUserProfile(profiles, copy);
}

export function deleteProfile(profiles: readonly PasswordProfile[], id: string): ProfileWriteResult {
  const builtin = rejectBuiltin(id);
  if (builtin) {
    return builtin;
  }
  if (!profiles.some((profile) => profile.id === id)) {
    return { ok: false, message: "That profile is no longer available." };
  }
  return validateProfileList(profiles.filter((profile) => profile.id !== id).map(cloneProfile));
}

export function deleteProfileIfConfirmed(
  profiles: readonly PasswordProfile[],
  id: string,
  confirmed: boolean,
): ProfileWriteResult | { ok: false; reason: "cancelled" } {
  if (!confirmed) {
    return { ok: false, reason: "cancelled" };
  }
  return deleteProfile(profiles, id);
}
