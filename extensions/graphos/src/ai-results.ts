import { publishedSchema } from "./variant";

export function requireGraphRef(graphRef: string) {
  if (!/^[^@\s]+@[^@\s]+$/.test(graphRef)) {
    throw new Error("Use a graph ref in the form graph-id@variant. Use Find Graph Variants if you do not know it.");
  }
  return graphRef;
}

export async function requirePublishedSchema(graphRef: string) {
  const schema = await publishedSchema(requireGraphRef(graphRef));
  if (!schema) throw new Error(`There is no published schema for ${graphRef}.`);
  return schema;
}

export function preview(text: string | null | undefined, limit = 750) {
  return text && text.length > limit ? text.slice(0, limit) + "…" : text;
}

export function excerpt<T, U>(items: readonly T[], limit: number, map: (item: T) => U) {
  return { items: items.slice(0, limit).map(map), available: items.length };
}
