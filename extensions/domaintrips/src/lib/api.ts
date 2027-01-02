import { getPreferenceValues } from "@raycast/api";

export const API_URL = "https://api.domaintrips.com";
export const SITE_URL = "https://domaintrips.com";
const USER_AGENT = "DomainTrips-Raycast/1.0";

export type Credits = { charged?: number; remaining?: number };

export type ToolResponse = {
  success: boolean;
  data?: Record<string, unknown>;
  cached?: boolean;
  credits?: Credits;
  request_id?: string;
};

type ErrorBody = { error?: string; code?: string };

export class ToolError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ToolError";
    this.status = status;
    this.code = code;
  }
}

const NETWORK_ERROR = "Could not reach DomainTrips.";

/** fetch() errors can quote request headers, so they are never shown as they are. */
async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new ToolError(NETWORK_ERROR, 0);
  }
}

function apiKeyOf(): string {
  const key = getPreferenceValues<Preferences>().apiKey.trim();
  if (!/^[\x21-\x7e]{8,256}$/.test(key)) {
    throw new ToolError("The API key in the extension preferences is not valid.", 401, "invalid_api_key");
  }
  return key;
}

export async function runTool(
  slug: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ToolResponse> {
  const response = await request(`${API_URL}/v1/tools/${encodeURIComponent(slug)}`, {
    method: "POST",
    headers: {
      "X-API-Key": apiKeyOf(),
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify(body),
    signal,
  });
  const payload = (await response.json().catch(() => undefined)) as (ToolResponse & ErrorBody) | undefined;
  if (!response.ok || !payload?.success) {
    throw new ToolError(
      payload?.error ?? `DomainTrips answered with status ${response.status}.`,
      response.status,
      payload?.code,
    );
  }
  return payload;
}

export type FieldType = "string" | "integer" | "number" | "boolean" | "array";

export type ToolField = {
  name: string;
  type: FieldType;
  itemType?: "string" | "integer";
  required: boolean;
  description?: string;
  options?: string[];
  example?: unknown;
};

export type ToolInfo = {
  slug: string;
  name: string;
  description: string;
  cost?: string;
  group: string;
  fields: ToolField[];
};

type Schema = {
  type?: string;
  description?: string;
  deprecated?: boolean;
  enum?: string[];
  items?: { type?: string };
  properties?: Record<string, Schema>;
  required?: string[];
};

type Operation = {
  summary?: string;
  description?: string;
  tags?: string[];
  requestBody?: { content?: { "application/json"?: { schema?: Schema; example?: Record<string, unknown> } } };
};

const HIDDEN_TOOLS = new Set(["heartbeat"]);
const FIELD_TYPES: FieldType[] = ["string", "integer", "number", "boolean", "array"];

export async function loadTools(): Promise<ToolInfo[]> {
  const response = await request(`${API_URL}/v1/openapi.json`, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) {
    throw new Error(`Could not load the tool list (status ${response.status}).`);
  }
  const spec = (await response.json()) as { paths?: Record<string, { post?: Operation }> };
  const tools: ToolInfo[] = [];

  for (const [path, item] of Object.entries(spec.paths ?? {})) {
    const slug = /^\/v1\/tools\/([a-z0-9-]+)$/.exec(path)?.[1];
    const operation = item.post;
    if (!slug || !operation || HIDDEN_TOOLS.has(slug)) continue;

    const content = operation.requestBody?.content?.["application/json"];
    const schema = content?.schema ?? {};
    const required = new Set(schema.required ?? []);
    const fields: ToolField[] = [];

    for (const [name, property] of Object.entries(schema.properties ?? {})) {
      const type = property.type as FieldType;
      if (property.deprecated || !FIELD_TYPES.includes(type)) continue;
      const itemType = property.items?.type;
      if (type === "array" && itemType !== "string" && itemType !== "integer") continue;
      fields.push({
        name,
        type,
        itemType: type === "array" ? (itemType as "string" | "integer") : undefined,
        required: required.has(name),
        description: property.description,
        options: property.enum,
        example: content?.example?.[name],
      });
    }

    const description = operation.description ?? "";
    tools.push({
      slug,
      name: operation.summary ?? slug,
      description: description.replace(/\s*Costs [^.]+\.\s*$/, "").trim(),
      cost: /Costs ([^.]+?), charged only on success\./.exec(description)?.[1],
      group: operation.tags?.[0] ?? "other",
      fields,
    });
  }

  return tools.sort((a, b) => a.name.localeCompare(b.name));
}
