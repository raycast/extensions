import type { Method } from "./http";

export interface Schema {
  type?: string | string[];
  enum?: unknown[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  description?: string;
  $ref?: string;
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
}
export interface Parameter {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: Schema;
  $ref?: string;
}
type Security = Record<string, unknown>[];
interface RawOperation {
  tags?: string[];
  summary?: string;
  description?: string;
  security?: Security;
  parameters?: Parameter[];
  requestBody?: { content?: Record<string, { schema?: Schema }> };
}
export interface OpenApi {
  info: { title: string; version: string };
  security?: Security;
  paths: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, Schema>; parameters?: Record<string, Parameter> };
}
export interface Operation {
  id: string;
  method: Method;
  path: string;
  group: string;
  summary: string;
  description: string;
  /** False when the server takes only the web app's own session for it. */
  tokenAllowed: boolean;
  parameters: Parameter[];
  body?: { contentType: string; schema?: Schema };
}

const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
/** Read's upload routes take the file as the body; its description does not list a body for them. */
const UPLOADS = ["/api/v1/files", "/api/v1/memory/import", "/api/v1/memory/import/preview"];

export function resolve(api: OpenApi, schema: Schema | undefined): Schema | undefined {
  const name = schema?.$ref?.split("/").pop();
  return name ? api.components?.schemas?.[name] : schema;
}

export function listOperations(api: OpenApi): Operation[] {
  const operations: Operation[] = [];
  for (const [path, item] of Object.entries(api.paths)) {
    for (const method of METHODS) {
      const operation = item[method.toLowerCase()] as RawOperation | undefined;
      if (!operation) continue;
      const security = operation.security ?? api.security ?? [];
      const own = new Map<string, Parameter>();
      for (const raw of [...((item.parameters as Parameter[]) ?? []), ...(operation.parameters ?? [])]) {
        const name = raw.$ref?.split("/").pop();
        const parameter = name ? api.components?.parameters?.[name] : raw;
        if (parameter) own.set(`${parameter.in}:${parameter.name}`, parameter);
      }
      // A path parameter the description forgot is still needed to build the address.
      for (const [, name] of path.matchAll(/\{([^}]+)\}/g)) {
        if (!own.has(`path:${name}`)) own.set(`path:${name}`, { name, in: "path", required: true });
      }
      const content = operation.requestBody?.content ?? {};
      const contentType = content["application/json"] ? "application/json" : Object.keys(content)[0];
      const upload = method === "POST" && UPLOADS.includes(path) && !contentType;
      operations.push({
        id: `${method} ${path}`,
        method,
        path,
        group: operation.tags?.[0] ?? "Other",
        summary: operation.summary ?? operation.description?.split(/\n|(?<=\.) /)[0] ?? path,
        description: operation.description ?? "",
        tokenAllowed: security.length === 0 || security.some((s) => "token" in s),
        parameters: [...own.values()].filter((p) => p.in === "path" || p.in === "query"),
        body: contentType
          ? { contentType, schema: resolve(api, content[contentType].schema) }
          : upload
            ? { contentType: "application/octet-stream" }
            : undefined,
      });
    }
  }
  return operations;
}

/** Fills the path; every path parameter is needed. */
export function buildPath(operation: Operation, values: Record<string, string>): string {
  return operation.path.replace(/\{([^}]+)\}/g, (_, name: string) => {
    const value = values[name]?.trim();
    if (!value) throw new Error(`Enter a value for ${name}`);
    if (value === "." || value === "..") throw new Error(`Invalid value for ${name}`);
    return encodeURIComponent(value);
  });
}

export function typeName(api: OpenApi, schema: Schema | undefined, depth = 0): string {
  const s = resolve(api, schema);
  if (!s) return "any";
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(" | ");
  const variants = s.anyOf ?? s.oneOf;
  if (variants) return variants.map((v) => typeName(api, v, depth + 1)).join(" | ");
  if (s.properties) {
    if (depth > 2) return "object";
    const fields = Object.entries(s.properties).map(([k, v]) => `${k}: ${typeName(api, v, depth + 1)}`);
    return `{ ${fields.join(", ")} }`;
  }
  if (s.type === "array" || s.items) return `${typeName(api, s.items, depth + 1)}[]`;
  return Array.isArray(s.type) ? s.type.join(" | ") : (s.type ?? "any");
}

function emptyValue(api: OpenApi, schema: Schema | undefined, depth = 0): unknown {
  const s = resolve(api, schema);
  if (!s || depth > 4) return null;
  if (s.enum) return s.enum[0];
  const type = Array.isArray(s.type) ? (s.type.includes("null") ? "null" : s.type[0]) : s.type;
  if (s.properties) {
    return Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, emptyValue(api, v, depth + 1)]));
  }
  switch (type) {
    case "string":
      return "";
    case "integer":
    case "number":
      return 0;
    case "boolean":
      return false;
    case "array":
      return [];
    case "object":
      return {};
    default:
      return null;
  }
}

/** Every field with an empty value, to edit: sent as it is it would overwrite what the person has. */
export const bodyTemplate = (api: OpenApi, operation: Operation) =>
  JSON.stringify(emptyValue(api, operation.body?.schema) ?? {}, null, 2);
