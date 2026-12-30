import type { Change, JsonObject, JsonPath } from "./config-file";

/**
 * Converts OpenCode V1 config keys to their V2 equivalents.
 *
 * Principle: the migrated config must mean exactly what OpenCode already reads from the V1 config,
 * so migrating never changes behavior. The mappings below were checked against OpenCode's own
 * normalization (`opencode debug config`, OpenCode 2.4.5), which reads V1 files and prints them in
 * V2 form. Fields OpenCode ignores are removed and reported as notes, so nothing disappears
 * silently.
 */

export interface MigrationNote {
  /** Dotted path of the V1 field the note is about. */
  path: string;
  message: string;
}

export interface MigrationGroup {
  id: string;
  title: string;
  /** Top-level V1 keys handled together (their order matters, e.g. `tools` before `permission`). */
  keys: string[];
}

export interface MigrationResult {
  data: JsonObject;
  notes: MigrationNote[];
  /** Groups that changed something. */
  groups: MigrationGroup[];
}

type Rule = { action: string; resource: string; effect: string };

export const MIGRATION_GROUPS: MigrationGroup[] = [
  { id: "update", title: "autoupdate → update", keys: ["autoupdate"] },
  { id: "share", title: "autoshare → share", keys: ["autoshare"] },
  { id: "snapshots", title: "snapshot → snapshots", keys: ["snapshot"] },
  { id: "media", title: "attachment → media", keys: ["attachment"] },
  { id: "references", title: "reference → references", keys: ["reference"] },
  { id: "plugins", title: "plugin → plugins", keys: ["plugin"] },
  { id: "commands", title: "command → commands", keys: ["command"] },
  { id: "permissions", title: "permission & tools → permissions", keys: ["tools", "permission"] },
  { id: "agents", title: "agent & mode → agents", keys: ["agent", "mode"] },
  { id: "small_model", title: "small_model → agents.title.model", keys: ["small_model"] },
  { id: "providers", title: "provider → providers", keys: ["provider"] },
  { id: "policies", title: "enabled/disabled_providers → policies", keys: ["enabled_providers", "disabled_providers"] },
  { id: "mcp", title: "MCP servers → mcp.servers", keys: ["mcp"] },
  { id: "compaction", title: "Outdated compaction settings", keys: ["compaction"] },
  { id: "experimental", title: "Outdated experimental settings", keys: ["experimental", "subagent_depth"] },
  { id: "skills", title: "skills paths/urls → skills list", keys: ["skills"] },
  { id: "removed", title: "Settings with no effect in V2", keys: ["layout", "logLevel", "server"] },
];

/** The migration group that handles a top-level key. */
export function groupForKey(key: string): MigrationGroup | undefined {
  return MIGRATION_GROUPS.find((g) => g.keys.includes(key));
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function setIfDefined(target: JsonObject, key: string, value: unknown) {
  if (value !== undefined) target[key] = value;
}

/** `clientId` → `client_id`. */
function snakeCase(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

/** Deep-merge `extra` into `base`; values already in `base` (the V2 key) win. */
function mergePreferBase(base: unknown, extra: unknown): unknown {
  if (base === undefined) return extra;
  if (isObject(base) && isObject(extra)) {
    const out: JsonObject = { ...extra };
    for (const [k, v] of Object.entries(base)) out[k] = mergePreferBase(v, extra[k]);
    return out;
  }
  return base;
}

// ---------------------------------------------------------------------------------------------
// Permissions
// ---------------------------------------------------------------------------------------------

/** V1 tool and permission names that were renamed in V2. */
const TOOL_ACTIONS: Record<string, string> = { bash: "shell", write: "edit", patch: "edit", task: "subagent" };
const PERMISSION_ACTIONS: Record<string, string> = { bash: "shell", task: "subagent" };

function rulesFromTools(tools: unknown): Rule[] {
  if (!isObject(tools)) return [];
  return Object.entries(tools)
    .filter(([, enabled]) => typeof enabled === "boolean")
    .map(([tool, enabled]) => ({
      action: TOOL_ACTIONS[tool] ?? tool,
      resource: "*",
      effect: enabled ? "allow" : "deny",
    }));
}

function rulesFromPermission(permission: unknown): Rule[] {
  if (typeof permission === "string") return [{ action: "*", resource: "*", effect: permission }];
  if (!isObject(permission)) return [];
  const rules: Rule[] = [];
  for (const [name, value] of Object.entries(permission)) {
    const action = PERMISSION_ACTIONS[name] ?? name;
    if (typeof value === "string") {
      rules.push({ action, resource: "*", effect: value });
    } else if (isObject(value)) {
      for (const [resource, effect] of Object.entries(value)) {
        if (typeof effect === "string") rules.push({ action, resource, effect });
      }
    }
  }
  return rules;
}

// ---------------------------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------------------------

const AGENT_KEEP = ["description", "mode", "hidden", "color", "steps", "disabled", "request", "permissions", "system"];

export function migrateAgent(
  agent: unknown,
  basePath: string,
  notes: MigrationNote[],
  defaultMode?: string,
): JsonObject {
  if (!isObject(agent)) return {};
  const out: JsonObject = {};
  if (typeof agent.model === "string") {
    out.model = typeof agent.variant === "string" ? `${agent.model}#${agent.variant}` : agent.model;
  } else if (agent.model !== undefined) {
    out.model = agent.model;
  }
  if (agent.variant !== undefined && agent.model === undefined) {
    notes.push({
      path: `${basePath}.variant`,
      message: "Ignored by OpenCode because the agent has no model; removed.",
    });
  }
  const body: JsonObject = { ...(isObject(agent.options) ? agent.options : {}) };
  setIfDefined(body, "temperature", agent.temperature);
  setIfDefined(body, "top_p", agent.top_p);
  if (Object.keys(body).length > 0) {
    out.request = mergePreferBase(agent.request, { body });
  } else {
    setIfDefined(out, "request", agent.request);
  }
  setIfDefined(out, "system", agent.system ?? agent.prompt);
  for (const key of AGENT_KEEP) if (!(key in out)) setIfDefined(out, key, agent[key]);
  if (out.steps === undefined) setIfDefined(out, "steps", agent.maxSteps);
  if (out.disabled === undefined) setIfDefined(out, "disabled", agent.disable);
  if (out.mode === undefined && defaultMode) out.mode = defaultMode;
  const rules = [...rulesFromTools(agent.tools), ...rulesFromPermission(agent.permission)];
  if (rules.length > 0) {
    out.permissions = [...rules, ...(Array.isArray(agent.permissions) ? (agent.permissions as Rule[]) : [])];
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------------------------

const MODEL_DROPPED = [
  "release_date",
  "attachment",
  "reasoning",
  "temperature",
  "interleaved",
  "status",
  "experimental",
  "provider",
];

function migrateModel(model: unknown, basePath: string, notes: MigrationNote[]): JsonObject {
  if (!isObject(model)) return {};
  const out: JsonObject = {};
  setIfDefined(out, "modelID", model.modelID ?? model.id);
  for (const key of [
    "name",
    "family",
    "type",
    "package",
    "headers",
    "body",
    "limit",
    "disabled",
    "compatibility",
    "releaseDate",
  ]) {
    setIfDefined(out, key, model[key]);
  }
  setIfDefined(out, "settings", model.settings ?? model.options);

  const capabilities: JsonObject = isObject(model.capabilities) ? { ...model.capabilities } : {};
  if (typeof model.tool_call === "boolean" && capabilities.tools === undefined) capabilities.tools = model.tool_call;
  if (isObject(model.modalities)) {
    setIfDefined(capabilities, "input", capabilities.input ?? model.modalities.input);
    setIfDefined(capabilities, "output", capabilities.output ?? model.modalities.output);
  }
  if (Object.keys(capabilities).length > 0) out.capabilities = capabilities;

  if (Array.isArray(model.variants)) {
    out.variants = model.variants;
  } else if (isObject(model.variants)) {
    out.variants = Object.entries(model.variants).map(([id, settings]) => ({ id, settings }));
  }
  if (Array.isArray(model.cost)) {
    out.cost = model.cost;
  } else if (isObject(model.cost)) {
    const { cache_read, cache_write, cache, ...rest } = model.cost;
    const cacheOut: JsonObject = isObject(cache) ? { ...cache } : {};
    setIfDefined(cacheOut, "read", cache_read);
    setIfDefined(cacheOut, "write", cache_write);
    out.cost = [{ ...rest, cache: cacheOut }];
  }
  for (const key of MODEL_DROPPED) {
    if (model[key] !== undefined) {
      notes.push({ path: `${basePath}.${key}`, message: "Ignored by OpenCode V2; removed." });
    }
  }
  return out;
}

function migrateProvider(provider: unknown, basePath: string, notes: MigrationNote[]): JsonObject {
  if (!isObject(provider)) return {};
  const out: JsonObject = {};
  for (const key of ["name", "env", "canonical", "compatibility", "body"]) setIfDefined(out, key, provider[key]);
  if (typeof provider.package === "string") out.package = provider.package;
  else if (typeof provider.npm === "string")
    out.package = provider.npm.includes(":") ? provider.npm : `aisdk:${provider.npm}`;

  const settings: JsonObject = isObject(provider.settings) ? { ...provider.settings } : {};
  let headers: JsonObject | undefined = isObject(provider.headers) ? { ...provider.headers } : undefined;
  if (isObject(provider.options)) {
    const { headers: optionHeaders, ...options } = provider.options;
    Object.assign(settings, { ...options, ...settings });
    if (isObject(optionHeaders)) headers = { ...optionHeaders, ...(headers ?? {}) };
  }
  if (Object.keys(settings).length > 0) out.settings = settings;
  if (headers) out.headers = headers;

  if (isObject(provider.models)) {
    out.models = Object.fromEntries(
      Object.entries(provider.models).map(([id, model]) => [
        id,
        migrateModel(model, `${basePath}.models.${id}`, notes),
      ]),
    );
  }
  for (const key of ["api", "whitelist", "blacklist", "id"]) {
    if (provider[key] !== undefined) {
      notes.push({ path: `${basePath}.${key}`, message: "Ignored by OpenCode V2; removed." });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// MCP
// ---------------------------------------------------------------------------------------------

function migrateMcpServer(server: JsonObject): JsonObject {
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(server)) {
    if (key === "enabled") {
      if (server.disabled === undefined && typeof value === "boolean") out.disabled = !value;
    } else if (key === "timeout" && typeof value === "number") {
      out.timeout = { startup: value, catalog: value, execution: value };
    } else if (key === "oauth" && isObject(value)) {
      out.oauth = Object.fromEntries(Object.entries(value).map(([k, v]) => [snakeCase(k), v]));
    } else {
      out[key] = value;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Migration
// ---------------------------------------------------------------------------------------------

/** A V1 plugin entry: a package string, or a `[package, options]` tuple. */
function migratePluginEntry(entry: unknown): unknown {
  if (Array.isArray(entry) && typeof entry[0] === "string") {
    return isObject(entry[1]) && Object.keys(entry[1]).length > 0 ? { package: entry[0], options: entry[1] } : entry[0];
  }
  return entry;
}

/** A V1 command: `subtask` is `subagent`, and `variant` is part of the model (`model#variant`). */
export function migrateCommand(command: JsonObject, basePath: string, notes: MigrationNote[]): JsonObject {
  const { subtask, variant, ...rest } = command;
  const out: JsonObject = { ...rest };
  if (subtask !== undefined && out.subagent === undefined) out.subagent = subtask;
  if (typeof variant === "string") {
    if (typeof out.model === "string" && !out.model.includes("#")) out.model = `${out.model}#${variant}`;
    else if (out.model === undefined) {
      notes.push({
        path: `${basePath}.variant`,
        message: "Ignored by OpenCode because the command has no model; removed.",
      });
    }
  }
  return out;
}

type Migrator = (data: JsonObject, notes: MigrationNote[]) => void;

function rename(from: string, to: string, convert: (value: unknown) => unknown = (v) => v): Migrator {
  return (data, notes) => {
    if (data[from] === undefined) return;
    if (data[to] === undefined) data[to] = convert(data[from]);
    else notes.push({ path: from, message: `\`${to}\` is already set, so the old value was removed.` });
    delete data[from];
  };
}

const MIGRATORS: Record<string, Migrator> = {
  update: rename("autoupdate", "update", (v) => (v === false ? "disable" : v === "notify" ? "notify" : "auto")),
  share: rename("autoshare", "share", (v) => (v === true ? "auto" : "manual")),
  snapshots: rename("snapshot", "snapshots"),
  media: (data, notes) => {
    if (data.attachment === undefined) return;
    data.media = mergePreferBase(data.media, data.attachment);
    delete data.attachment;
    void notes;
  },
  references: (data) => {
    if (data.reference === undefined) return;
    data.references = mergePreferBase(data.references, data.reference);
    delete data.reference;
  },
  plugins: (data) => {
    if (data.plugin === undefined) return;
    data.plugins = [
      // V1 `["name", { options }]` tuples are `{ package, options }` objects in V2.
      ...(Array.isArray(data.plugin) ? data.plugin.map(migratePluginEntry) : []),
      ...(Array.isArray(data.plugins) ? data.plugins : []),
    ];
    delete data.plugin;
  },
  commands: (data, notes) => {
    if (!isObject(data.command)) return;
    const commands: JsonObject = {};
    for (const [name, command] of Object.entries(data.command)) {
      if (!isObject(command)) continue;
      commands[name] = migrateCommand(command, `command.${name}`, notes);
    }
    data.commands = mergePreferBase(data.commands, commands);
    delete data.command;
  },
  permissions: (data) => {
    if (data.tools === undefined && data.permission === undefined) return;
    const rules = [...rulesFromTools(data.tools), ...rulesFromPermission(data.permission)];
    const existing = Array.isArray(data.permissions) ? data.permissions : [];
    if (rules.length > 0 || existing.length > 0) data.permissions = [...rules, ...existing];
    delete data.tools;
    delete data.permission;
  },
  agents: (data, notes) => {
    if (data.agent === undefined && data.mode === undefined) return;
    const agents: JsonObject = {};
    if (isObject(data.agent)) {
      for (const [id, agent] of Object.entries(data.agent)) agents[id] = migrateAgent(agent, `agent.${id}`, notes);
    }
    if (isObject(data.mode)) {
      for (const [id, agent] of Object.entries(data.mode)) {
        agents[id] = mergePreferBase(agents[id], migrateAgent(agent, `mode.${id}`, notes, "primary"));
      }
    }
    data.agents = mergePreferBase(data.agents, agents);
    delete data.agent;
    delete data.mode;
  },
  small_model: (data, notes) => {
    if (data.small_model === undefined) return;
    const agents = isObject(data.agents) ? data.agents : {};
    const title = isObject(agents.title) ? agents.title : {};
    if (title.model === undefined) {
      data.agents = { ...agents, title: { ...title, model: data.small_model } };
      notes.push({
        path: "small_model",
        message: "OpenCode uses it for the title agent, so it moved to `agents.title.model`.",
      });
    } else {
      notes.push({
        path: "small_model",
        message: "`agents.title.model` is already set, so the old value was removed.",
      });
    }
    delete data.small_model;
  },
  providers: (data, notes) => {
    if (!isObject(data.provider)) return;
    const providers: JsonObject = {};
    for (const [id, provider] of Object.entries(data.provider)) {
      providers[id] = migrateProvider(provider, `provider.${id}`, notes);
    }
    data.providers = mergePreferBase(data.providers, providers);
    delete data.provider;
  },
  policies: (data) => {
    if (data.enabled_providers === undefined && data.disabled_providers === undefined) return;
    const policies: Rule[] = [];
    if (Array.isArray(data.enabled_providers)) {
      policies.push({ action: "provider.use", resource: "*", effect: "deny" });
      for (const id of data.enabled_providers)
        policies.push({ action: "provider.use", resource: String(id), effect: "allow" });
    }
    if (Array.isArray(data.disabled_providers)) {
      for (const id of data.disabled_providers)
        policies.push({ action: "provider.use", resource: String(id), effect: "deny" });
    }
    data.policies = [...policies, ...(Array.isArray(data.policies) ? data.policies : [])];
    delete data.enabled_providers;
    delete data.disabled_providers;
  },
  mcp: (data) => {
    if (!isObject(data.mcp)) return;
    const { timeout, servers, ...legacy } = data.mcp;
    const legacyServers = Object.entries(legacy).filter(([, v]) => isObject(v));
    if (legacyServers.length === 0) return;
    const migrated = Object.fromEntries(
      legacyServers.map(([name, server]) => [name, migrateMcpServer(server as JsonObject)]),
    );
    const out: JsonObject = {};
    setIfDefined(out, "timeout", timeout);
    out.servers = { ...migrated, ...(isObject(servers) ? servers : {}) };
    data.mcp = out;
  },
  compaction: (data, notes) => {
    if (!isObject(data.compaction)) return;
    const { prune, tail_turns, preserve_recent_tokens, reserved, ...rest } = data.compaction;
    if (
      prune === undefined &&
      tail_turns === undefined &&
      preserve_recent_tokens === undefined &&
      reserved === undefined
    )
      return;
    const out: JsonObject = { ...rest };
    if (preserve_recent_tokens !== undefined) {
      out.keep = mergePreferBase(out.keep, { tokens: preserve_recent_tokens });
    }
    if (reserved !== undefined && out.buffer === undefined) out.buffer = reserved;
    if (prune !== undefined) notes.push({ path: "compaction.prune", message: "Ignored by OpenCode V2; removed." });
    if (tail_turns !== undefined)
      notes.push({ path: "compaction.tail_turns", message: "Ignored by OpenCode V2; removed." });
    data.compaction = out;
  },
  experimental: (data, notes) => {
    const DROPPED = ["batch_tool", "disable_paste_summary", "primary_tools", "continue_loop_on_deny", "openTelemetry"];
    let changed = false;
    const experimental: JsonObject = isObject(data.experimental) ? { ...data.experimental } : {};
    for (const key of DROPPED) {
      if (experimental[key] !== undefined) {
        delete experimental[key];
        notes.push({ path: `experimental.${key}`, message: "Ignored by OpenCode V2; removed." });
        changed = true;
      }
    }
    if (experimental.mcp_timeout !== undefined) {
      const ms = experimental.mcp_timeout;
      delete experimental.mcp_timeout;
      const mcp: JsonObject = isObject(data.mcp) ? { ...data.mcp } : {};
      mcp.timeout = mergePreferBase(mcp.timeout, { catalog: ms, execution: ms });
      data.mcp = mcp;
      changed = true;
    }
    if (data.subagent_depth !== undefined) {
      if (experimental.subagent_depth === undefined) {
        experimental.subagent_depth = data.subagent_depth;
        notes.push({
          path: "subagent_depth",
          message:
            "OpenCode V2 ignores the top-level key. Moving it to `experimental.subagent_depth` makes it take effect again.",
        });
      }
      delete data.subagent_depth;
      changed = true;
    }
    if (!changed) return;
    if (Object.keys(experimental).length > 0) data.experimental = experimental;
    else delete data.experimental;
  },
  skills: (data) => {
    if (!isObject(data.skills)) return;
    const paths = Array.isArray(data.skills.paths) ? data.skills.paths : [];
    const urls = Array.isArray(data.skills.urls) ? data.skills.urls : [];
    data.skills = [...paths, ...urls];
  },
  removed: (data, notes) => {
    for (const key of ["layout", "logLevel", "server"]) {
      if (data[key] !== undefined) {
        delete data[key];
        notes.push({ path: key, message: "Has no effect in OpenCode V2; removed." });
      }
    }
  },
};

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Migrate a whole config, or only some groups. Groups run in a fixed order so that list-like
 * settings (permission rules, policies) end up in the order OpenCode evaluates them.
 */
export function migrateConfig(data: JsonObject, onlyGroups?: string[]): MigrationResult {
  const out = clone(data);
  const notes: MigrationNote[] = [];
  const groups: MigrationGroup[] = [];
  for (const group of MIGRATION_GROUPS) {
    if (onlyGroups && !onlyGroups.includes(group.id)) continue;
    const before = JSON.stringify(out);
    MIGRATORS[group.id](out, notes);
    if (JSON.stringify(out) !== before) groups.push(group);
  }
  return { data: out, notes, groups };
}

/**
 * The smallest set of changes turning `before` into `after`: objects are compared key by key so
 * comments and formatting inside untouched parts survive; anything else is replaced whole.
 */
export function diffToChanges(before: unknown, after: unknown, basePath: JsonPath = []): Change[] {
  if (deepEqual(before, after)) return [];
  if (isObject(before) && isObject(after)) {
    const changes: Change[] = [];
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      changes.push(...diffToChanges(before[key], after[key], [...basePath, key]));
    }
    return changes;
  }
  return [{ path: basePath, value: after }];
}
