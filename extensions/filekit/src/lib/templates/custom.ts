import { randomUUID } from "node:crypto";
import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";
import { validateFileName } from "../validation/filename";
import { CATEGORY_ORDER, type FileTemplate, type TemplateCategory } from "./types";

export const MAX_TEMPLATE_BYTES = 256 * 1024;
export const MAX_USER_TEMPLATES = 200;
const EXTENSION_RE = /^[a-z0-9][a-z0-9_+-]{0,15}$/;

export function newTemplateId(): string {
  return `user-${randomUUID()}`;
}

/** Validates one user template. Returns undefined for anything unsafe or malformed. */
export function validateTemplate(value: unknown): FileTemplate | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || !/^user-[a-f0-9-]{36}$/.test(value.id)) {
    return undefined;
  }
  if (typeof value.label !== "string" || !value.label.trim() || value.label.length > 60) {
    return undefined;
  }
  if (typeof value.content !== "string" || Buffer.byteLength(value.content) > MAX_TEMPLATE_BYTES) {
    return undefined;
  }
  const category = CATEGORY_ORDER.includes(value.category as TemplateCategory)
    ? (value.category as TemplateCategory)
    : "Custom";
  const extension =
    typeof value.extension === "string" && EXTENSION_RE.test(value.extension) ? value.extension : undefined;
  const nameCheck = typeof value.fixedName === "string" ? validateFileName(value.fixedName) : undefined;
  const fixedName = nameCheck?.ok ? nameCheck.name : undefined;
  if (extension && fixedName) {
    return undefined;
  }
  const keywords = Array.isArray(value.keywords)
    ? value.keywords.filter((k): k is string => typeof k === "string" && k.length <= 30).slice(0, 10)
    : [];
  return {
    id: value.id,
    label: value.label.trim(),
    category,
    ...(extension ? { extension } : {}),
    ...(fixedName ? { fixedName } : {}),
    content: value.content,
    ...(value.executable === true ? { executable: true } : {}),
    keywords,
    icon: "Document",
  };
}

export const userTemplatesSpec: VersionedSpec<FileTemplate[]> = {
  key: "user-templates",
  version: 1,
  fallback: () => [],
  validate: (data) =>
    Array.isArray(data)
      ? data
          .map(validateTemplate)
          .filter((t): t is FileTemplate => t !== undefined)
          .slice(0, MAX_USER_TEMPLATES)
      : undefined,
};

export function createUserTemplateStore(storage: KeyValueStore) {
  return createVersionedStore(storage, userTemplatesSpec);
}

export function upsertTemplate(list: FileTemplate[], template: FileTemplate): FileTemplate[] {
  const i = list.findIndex((t) => t.id === template.id);
  return i < 0 ? [...list, template] : list.map((t) => (t.id === template.id ? template : t));
}
