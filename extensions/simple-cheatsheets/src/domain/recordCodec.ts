import type { Cheatsheet } from "./types";
import {
  CATEGORY_MAX_CHARACTERS,
  countCharacters,
  DESCRIPTION_MAX_CHARACTERS,
  TITLE_MAX_CHARACTERS,
} from "./validation";
import { RECORD_SCHEMA_VERSION } from "./types";

export type StoredRecordResult = { ok: true; record: Cheatsheet } | { ok: false; reason: string };

const LEGACY_TAG_MAX_COUNT = 20;
const LEGACY_TAG_MAX_CHARACTERS = 30;

const EXPECTED_KEYS = [
  "id",
  "schemaVersion",
  "title",
  "description",
  "category",
  "markdown",
  "createdAt",
  "updatedAt",
  "revision",
].sort();

const LEGACY_V1_KEYS = [
  "id",
  "schemaVersion",
  "title",
  "markdown",
  "tags",
  "createdAt",
  "updatedAt",
  "revision",
].sort();

export function decodeStoredRecord(value: unknown): StoredRecordResult {
  if (typeof value !== "string") {
    return { ok: false, reason: "The stored value is not text." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { ok: false, reason: "The stored text is not valid JSON." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "The stored value is not a cheatsheet object." };
  }

  const record = parsed as Record<string, unknown>;
  if (typeof record.schemaVersion === "number" && record.schemaVersion > RECORD_SCHEMA_VERSION) {
    return { ok: false, reason: `The record uses unsupported schema version ${record.schemaVersion}.` };
  }

  if (record.schemaVersion === 1) {
    return decodeLegacyRecord(record);
  }

  if (record.schemaVersion !== RECORD_SCHEMA_VERSION) {
    return { ok: false, reason: "The record uses an unrecognized schema version." };
  }

  if (!hasExactKeys(record, EXPECTED_KEYS)) {
    return { ok: false, reason: "The record has an unexpected shape." };
  }

  const base = validateCommonFields(record);
  if (!base.ok) {
    return base;
  }

  if (typeof record.description !== "string" || record.description !== record.description.trim()) {
    return { ok: false, reason: "The record has no valid description." };
  }
  if (countCharacters(record.description) > DESCRIPTION_MAX_CHARACTERS) {
    return { ok: false, reason: "The record description is too long." };
  }
  if (typeof record.category !== "string" || record.category !== record.category.trim()) {
    return { ok: false, reason: "The record has no valid category." };
  }
  if (countCharacters(record.category) > CATEGORY_MAX_CHARACTERS) {
    return { ok: false, reason: "The record category is too long." };
  }

  return {
    ok: true,
    record: {
      ...base.record,
      description: record.description,
      category: record.category,
    },
  };
}

export function encodeStoredRecord(record: Cheatsheet): string {
  return JSON.stringify(record);
}

function decodeLegacyRecord(record: Record<string, unknown>): StoredRecordResult {
  if (!hasExactKeys(record, LEGACY_V1_KEYS)) {
    return { ok: false, reason: "The record has an unexpected shape." };
  }
  const base = validateCommonFields(record);
  if (!base.ok) {
    return base;
  }
  if (!isValidLegacyTags(record.tags)) {
    return { ok: false, reason: "The record has invalid tags." };
  }

  // Schema version 1 stored tags instead of a description and category.
  // Keep the tag text as a recoverable description in the upgraded record.
  const description = Array.from(record.tags.join(", ")).slice(0, DESCRIPTION_MAX_CHARACTERS).join("").trim();

  return {
    ok: true,
    record: {
      ...base.record,
      description,
      category: "",
    },
  };
}

function validateCommonFields(
  record: Record<string, unknown>,
): { ok: true; record: Omit<Cheatsheet, "description" | "category"> } | { ok: false; reason: string } {
  if (typeof record.id !== "string" || !record.id) {
    return { ok: false, reason: "The record has no valid identifier." };
  }
  if (typeof record.title !== "string" || !record.title || record.title !== record.title.trim()) {
    return { ok: false, reason: "The record has no valid title." };
  }
  if (countCharacters(record.title) > TITLE_MAX_CHARACTERS) {
    return { ok: false, reason: "The record title is too long." };
  }
  if (typeof record.markdown !== "string" || !/\S/u.test(record.markdown)) {
    return { ok: false, reason: "The record has no valid Markdown." };
  }
  if (!isValidTimestamp(record.createdAt) || !isValidTimestamp(record.updatedAt)) {
    return { ok: false, reason: "The record has invalid timestamps." };
  }
  if (!Number.isInteger(record.revision) || (record.revision as number) < 1) {
    return { ok: false, reason: "The record has an invalid revision." };
  }

  return {
    ok: true,
    record: {
      id: record.id,
      schemaVersion: RECORD_SCHEMA_VERSION,
      title: record.title,
      markdown: record.markdown,
      createdAt: record.createdAt as string,
      updatedAt: record.updatedAt as string,
      revision: record.revision as number,
    },
  };
}

function hasExactKeys(record: Record<string, unknown>, expected: string[]): boolean {
  const keys = Object.keys(record).sort();
  return keys.length === expected.length && keys.every((key, index) => key === expected[index]);
}

function isValidLegacyTags(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length > LEGACY_TAG_MAX_COUNT) {
    return false;
  }

  const seen = new Set<string>();
  return value.every((tag) => {
    if (typeof tag !== "string" || !tag || tag !== tag.trim() || /[,，]/u.test(tag)) {
      return false;
    }
    if (countCharacters(tag) > LEGACY_TAG_MAX_CHARACTERS) {
      return false;
    }

    const key = tag.normalize("NFC").toLowerCase();
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function isValidTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
