import { useCachedPromise } from "@raycast/utils";
import { loadFailed } from "./errors";
import { standards } from "./lib";

export interface Attribute {
  name: string;
  label?: string;
  type: string;
  required?: boolean;
}

export interface StandardsObject {
  name: string;
  label: string;
  pluralLabel?: string;
  description?: string;
  icon?: string;
  color?: string;
  labelExpression?: string;
  attributes: Attribute[];
}

export function useObjects() {
  return useCachedPromise(
    async () => {
      const objects = (await standards().schemaObjects.list({})) as unknown as StandardsObject[];
      return [...objects].sort((a, b) => objectTitle(a).localeCompare(objectTitle(b)));
    },
    [],
    { onError: loadFailed },
  );
}

export const objectTitle = (o: StandardsObject) => o.pluralLabel || o.label || o.name;

export function matchesObject(o: StandardsObject, query: string) {
  const q = query.trim().toLowerCase();
  return !q || [o.name, o.label, o.pluralLabel].some((v) => v?.toLowerCase().includes(q));
}

const TEXT_TYPES = new Set(["text", "email", "url"]);

/** The text fields asked at creation: those naming the record, then the required ones. */
export function creationFields(o: StandardsObject): Attribute[] {
  const texts = o.attributes.filter((a) => TEXT_TYPES.has(a.type));
  const naming = texts.filter((a) => new RegExp(`\\b${a.name}\\b`).test(o.labelExpression ?? ""));
  const base = naming.length ? naming : texts.filter((a) => ["name", "title"].includes(a.name));
  const required = texts.filter((a) => a.required && !base.includes(a));
  return [...base, ...required];
}
