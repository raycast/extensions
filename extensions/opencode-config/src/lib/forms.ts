import type { JsonObject } from "./config-file";
import { formatStringMap, joinCommand, parseStringMap, splitCommand } from "./values";

/**
 * Conversions between config entries and the flat values of the MCP server and provider forms.
 * Building an entry starts from the previous value, so settings the form doesn't show are kept.
 */

function asObject(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? { ...(value as JsonObject) } : {};
}

function setOrDelete(target: JsonObject, key: string, value: unknown) {
  const empty =
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0) ||
    (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0);
  if (empty) delete target[key];
  else target[key] = value;
}

function parseOptionalInt(text: string, label: string): { value?: number; error?: string } {
  const trimmed = text.trim();
  if (!trimmed) return {};
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value <= 0) return { error: `${label} must be a whole number above 0` };
  return { value };
}

// ---------------------------------------------------------------------------------------------
// MCP servers
// ---------------------------------------------------------------------------------------------

export interface McpFormValues {
  type: "local" | "remote";
  command: string;
  cwd: string;
  environment: string;
  url: string;
  headers: string;
  /** "default" (OpenCode decides), "off" (`oauth: false`) or "custom" (keep the configured object). */
  oauth: "default" | "off" | "custom";
  enabled: boolean;
  startup: string;
  catalog: string;
  execution: string;
  protocol: string;
}

export function mcpFormValues(value: unknown): McpFormValues {
  const server = asObject(value);
  const timeout = asObject(server.timeout);
  const legacyTimeout = typeof server.timeout === "number" ? String(server.timeout) : "";
  const type =
    server.type === "remote" || (server.type === undefined && typeof server.url === "string") ? "remote" : "local";
  return {
    type,
    command: joinCommand(server.command),
    cwd: typeof server.cwd === "string" ? server.cwd : "",
    environment: formatStringMap(server.environment ?? server.env, "="),
    url: typeof server.url === "string" ? server.url : "",
    headers: formatStringMap(server.headers, ": "),
    oauth: server.oauth === false ? "off" : server.oauth && typeof server.oauth === "object" ? "custom" : "default",
    enabled: server.disabled !== true && server.enabled !== false,
    startup: timeout.startup !== undefined ? String(timeout.startup) : legacyTimeout,
    catalog: timeout.catalog !== undefined ? String(timeout.catalog) : legacyTimeout,
    execution: timeout.execution !== undefined ? String(timeout.execution) : legacyTimeout,
    protocol: typeof server.protocol === "string" ? server.protocol : "",
  };
}

export type FormErrors<T> = Partial<Record<keyof T, string>>;

export function buildMcpServer(
  previous: unknown,
  values: McpFormValues,
): { value?: JsonObject; errors: FormErrors<McpFormValues> } {
  const errors: FormErrors<McpFormValues> = {};
  const server = asObject(previous);
  // V1 keys the form replaces.
  delete server.enabled;
  delete server.env;
  server.type = values.type;

  if (values.type === "local") {
    const command = splitCommand(values.command);
    if (command.length === 0) errors.command = "Enter the command that starts the server";
    server.command = command;
    setOrDelete(server, "cwd", values.cwd.trim());
    const environment = parseStringMap(values.environment, "=");
    if (environment.error) errors.environment = environment.error;
    else setOrDelete(server, "environment", environment.value);
    for (const key of ["url", "headers", "oauth"]) delete server[key];
  } else {
    const url = values.url.trim();
    if (!url) errors.url = "Enter the server URL";
    else if (!/^https?:\/\//i.test(url) && !/^\{env:[^}]+\}$/.test(url)) errors.url = "Use an http:// or https:// URL";
    server.url = url;
    const headers = parseStringMap(values.headers, ":");
    if (headers.error) errors.headers = headers.error;
    else setOrDelete(server, "headers", headers.value);
    if (values.oauth === "off") server.oauth = false;
    else if (values.oauth === "default") delete server.oauth;
    for (const key of ["command", "cwd", "environment"]) delete server[key];
  }

  server.disabled = values.enabled ? undefined : true;
  if (server.disabled === undefined) delete server.disabled;

  const timeout: JsonObject = typeof server.timeout === "object" ? asObject(server.timeout) : {};
  for (const key of ["startup", "catalog", "execution"] as const) {
    const parsed = parseOptionalInt(values[key], "Timeout");
    if (parsed.error) errors[key] = parsed.error;
    setOrDelete(timeout, key, parsed.value);
  }
  setOrDelete(server, "timeout", timeout);
  setOrDelete(server, "protocol", values.protocol);

  return Object.keys(errors).length > 0 ? { errors } : { value: server, errors };
}

export function describeMcpServer(value: unknown): string | undefined {
  const server = asObject(value);
  if (typeof server.url === "string") return server.url;
  if (Array.isArray(server.command)) return joinCommand(server.command);
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------------------------

export type ApiKeyMode = "none" | "env" | "file" | "plain" | "keep";

export interface ProviderFormValues {
  name: string;
  package: string;
  baseURL: string;
  apiKeyMode: ApiKeyMode;
  envName: string;
  apiKey: string;
  headers: string;
  models: string;
}

/** `model-id` or `model-id = Display Name` lines. */
export function formatModelLines(models: unknown): string {
  return Object.entries(asObject(models))
    .map(([id, model]) => {
      const name = asObject(model).name;
      return typeof name === "string" && name !== id ? `${id} = ${name}` : id;
    })
    .join("\n");
}

export function parseModelLines(text: string, previous: unknown): { value?: JsonObject; error?: string } {
  const before = asObject(previous);
  const out: JsonObject = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const index = line.indexOf("=");
    const id = (index >= 0 ? line.slice(0, index) : line).trim();
    const name = index >= 0 ? line.slice(index + 1).trim() : "";
    if (!id || /\s/.test(id)) return { error: `"${line}" isn't a model ID. Use one ID per line, optionally "= Name".` };
    const model = asObject(before[id]);
    if (name) model.name = name;
    else if (index >= 0) delete model.name;
    out[id] = model;
  }
  return { value: Object.keys(out).length ? out : undefined };
}

export function providerFormValues(value: unknown): ProviderFormValues {
  const provider = asObject(value);
  const settings = asObject(provider.settings ?? provider.options);
  const env = Array.isArray(provider.env) ? provider.env.filter((e) => typeof e === "string") : [];
  const apiKey = typeof settings.apiKey === "string" ? settings.apiKey : "";
  let apiKeyMode: ApiKeyMode = "none";
  if (apiKey) apiKeyMode = "keep";
  else if (env.length > 0) apiKeyMode = "env";
  return {
    name: typeof provider.name === "string" ? provider.name : "",
    package:
      typeof provider.package === "string" ? provider.package : typeof provider.npm === "string" ? provider.npm : "",
    baseURL: typeof settings.baseURL === "string" ? settings.baseURL : "",
    apiKeyMode,
    envName: env.join(", "),
    apiKey: "",
    headers: formatStringMap(provider.headers, ": "),
    models: formatModelLines(provider.models),
  };
}

/**
 * Build a provider entry. For the "file" mode the caller writes the key to a private file first
 * and passes the `{file:…}` reference as `fileReference`.
 */
export function buildProvider(
  previous: unknown,
  values: ProviderFormValues,
  fileReference?: string,
): { value?: JsonObject; errors: FormErrors<ProviderFormValues> } {
  const errors: FormErrors<ProviderFormValues> = {};
  const provider = asObject(previous);
  const settings = asObject(provider.settings);

  setOrDelete(provider, "name", values.name.trim());
  setOrDelete(provider, "package", values.package.trim());
  const baseURL = values.baseURL.trim();
  if (baseURL && !/^https?:\/\//i.test(baseURL) && !/^\{env:[^}]+\}$/.test(baseURL)) {
    errors.baseURL = "Use an http:// or https:// URL";
  }
  setOrDelete(settings, "baseURL", baseURL);

  switch (values.apiKeyMode) {
    case "none":
      delete settings.apiKey;
      delete provider.env;
      break;
    case "env": {
      const names = values.envName
        .split(/[\s,]+/)
        .map((n) => n.trim())
        .filter(Boolean);
      if (names.length === 0) errors.envName = "Enter the environment variable that holds the key";
      else if (names.some((n) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(n))) errors.envName = "Use names like ACME_API_KEY";
      provider.env = names;
      delete settings.apiKey;
      break;
    }
    case "file":
      // The key is still needed with a reference: it's what gets written to the file.
      if (!values.apiKey.trim()) errors.apiKey = "Paste the API key";
      if (fileReference) settings.apiKey = fileReference;
      delete provider.env;
      break;
    case "plain":
      if (!values.apiKey.trim()) errors.apiKey = "Paste the API key";
      settings.apiKey = values.apiKey.trim();
      delete provider.env;
      break;
    case "keep":
      break;
  }
  setOrDelete(provider, "settings", settings);

  const headers = parseStringMap(values.headers, ":");
  if (headers.error) errors.headers = headers.error;
  else setOrDelete(provider, "headers", headers.value);

  const models = parseModelLines(values.models, provider.models);
  if (models.error) errors.models = models.error;
  else setOrDelete(provider, "models", models.value);

  return Object.keys(errors).length > 0 ? { errors } : { value: provider, errors };
}

export function describeProvider(value: unknown): string | undefined {
  const provider = asObject(value);
  const settings = asObject(provider.settings);
  const models = Object.keys(asObject(provider.models)).length;
  const parts = [
    typeof provider.name === "string" ? provider.name : undefined,
    typeof settings.baseURL === "string" ? settings.baseURL : undefined,
    models ? `${models} model${models === 1 ? "" : "s"}` : undefined,
  ].filter(Boolean);
  return parts.join(" · ") || undefined;
}

// ---------------------------------------------------------------------------------------------
// Agents and commands (JSON entries or markdown files)
// ---------------------------------------------------------------------------------------------

export interface EntityFormValues {
  description: string;
  model: string;
  /** Agents: "", "primary", "subagent" or "all". */
  mode: string;
  steps: string;
  color: string;
  hidden: boolean;
  disabled: boolean;
  /** Commands: agent to run with. */
  agent: string;
  /** Commands: "", "true" or "false". */
  subagent: string;
  /** Agent system prompt or command template (the markdown body). */
  body: string;
}

export const AGENT_FIELDS = ["description", "model", "mode", "steps", "color", "hidden", "disabled"] as const;
export const COMMAND_FIELDS = ["description", "agent", "model", "subagent"] as const;

/** Form values from a JSON entry, or from markdown frontmatter plus body. */
export function entityFormValues(kind: "agents" | "commands", entry: unknown, body?: string): EntityFormValues {
  const e = asObject(entry);
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const subagent = e.subagent ?? e.subtask;
  // A V1 `variant` is part of the model in V2 (`model#variant`), as the migration writes it.
  const model =
    typeof e.model === "string" && typeof e.variant === "string" && !e.model.includes("#")
      ? `${e.model}#${e.variant}`
      : text(e.model);
  return {
    description: text(e.description),
    model,
    mode: text(e.mode),
    steps: typeof e.steps === "number" ? String(e.steps) : typeof e.maxSteps === "number" ? String(e.maxSteps) : "",
    color: text(e.color),
    hidden: e.hidden === true,
    disabled: e.disabled === true || e.disable === true,
    agent: text(e.agent),
    subagent: typeof subagent === "boolean" ? String(subagent) : "",
    body: body ?? (kind === "agents" ? text(e.system ?? e.prompt) : text(e.template)),
  };
}

/**
 * A switch the form shows unchecked: removed, unless an explicit `false` is needed to override
 * `true` from another file (agents are deep-merged across files) or was already written here.
 */
function offSwitch(on: boolean, previous: unknown, below: boolean): boolean | undefined {
  if (on) return true;
  return previous === false || below ? false : undefined;
}

/**
 * The fields to write, with `undefined` for fields to remove. A model given as an object (not a
 * string) is left alone when the form's model is empty. `below` is the entry as the other files
 * define it, so switches turned off here still override them.
 */
export function entityFields(
  kind: "agents" | "commands",
  values: EntityFormValues,
  previous: unknown,
  below?: unknown,
): { fields: JsonObject; errors: FormErrors<EntityFormValues> } {
  const errors: FormErrors<EntityFormValues> = {};
  const prev = asObject(previous);
  const under = asObject(below);
  const fields: JsonObject = {
    description: values.description.trim() || undefined,
    model: values.model.trim() || (typeof prev.model === "object" ? prev.model : undefined),
  };
  if (kind === "agents") {
    const steps = parseOptionalInt(values.steps, "Steps");
    if (steps.error) errors.steps = steps.error;
    const color = values.color.trim();
    if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) errors.color = "Use a six-digit hex color like #ff6b6b";
    Object.assign(fields, {
      mode: values.mode || undefined,
      steps: steps.value,
      color: color || undefined,
      hidden: offSwitch(values.hidden, prev.hidden, under.hidden === true),
      disabled: offSwitch(
        values.disabled,
        prev.disabled ?? prev.disable,
        under.disabled === true || under.disable === true,
      ),
      // Outdated aliases are replaced by the fields above.
      maxSteps: undefined,
      disable: undefined,
    });
  } else {
    Object.assign(fields, {
      agent: values.agent.trim() || undefined,
      subagent: values.subagent === "" ? undefined : values.subagent === "true",
      subtask: undefined,
    });
    if (!values.body.trim()) errors.body = "Enter the prompt template";
  }
  return { fields, errors };
}

/** A JSON entry built from the previous entry and the form. */
export function buildEntityEntry(
  kind: "agents" | "commands",
  previous: unknown,
  fields: JsonObject,
  body: string,
): JsonObject {
  const entry = asObject(previous);
  for (const [key, value] of Object.entries(fields)) setOrDelete(entry, key, value);
  if (kind === "agents") {
    delete entry.prompt;
    setOrDelete(entry, "system", body.trim());
  } else {
    entry.template = body.trim();
  }
  return entry;
}
