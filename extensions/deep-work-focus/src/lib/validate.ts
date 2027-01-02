import type {
  Ack,
  ApiContext,
  Art,
  ArtIntervalSec,
  Catalog,
  Category,
  Config,
  EndReason,
  EventName,
  EventV1,
  Failure,
  Health,
  Hook,
  Mode,
  Phase,
  Plan,
  Preset,
  RequestV1,
  ResultV1,
  Rules,
  State,
  Target,
} from "./types.ts";

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const EVENT_NAMES = new Set<EventName>(["onStart", "onPause", "onResume", "onComplete", "onCancel", "onBlock"]);
const PHASES = new Set<Phase>(["running", "paused", "completed", "canceled"]);
const END_REASONS = new Set<EndReason>(["expired", "complete", "cancel", "terminated"]);
const FAILURES = new Set<Failure>(["invalid", "busy", "stale", "idle", "expired", "permission", "unavailable"]);
const MODES = new Set<Mode>(["block", "allow"]);

export const SELF_EXTENSION_OWNER = "aesadde";
export const SELF_EXTENSION_NAME = "deep-work-focus";

export class ValidationError extends Error {
  readonly code: "invalid" | "unsupported_version";

  constructor(message: string, code: "invalid" | "unsupported_version" = "invalid") {
    super(message);
    this.name = "ValidationError";
    this.code = code;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isValidUUID(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

export function isNonNegInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isPosInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function assertAllowedKeys(obj: Record<string, unknown>, allowed: string[], label: string): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(obj)) {
    if (!allowedSet.has(key)) {
      throw new ValidationError(`Unexpected key "${key}" in ${label}`);
    }
  }
}

export type NormalizedSite = {
  host: string;
  path: string;
  canonical: string;
};

function isValidHost(host: string): boolean {
  if (!host || host.length > 253) return false;
  for (let i = 0; i < host.length; i += 1) {
    const code = host.charCodeAt(i);
    const isLower = code >= 97 && code <= 122;
    const isDigit = code >= 48 && code <= 57;
    const isAllowed = code === 45 || code === 46;
    if (!(isLower || isDigit || isAllowed)) return false;
  }
  const labels = host.split(".");
  if (labels.length < 2 && host !== "localhost") return false;
  for (const label of labels) {
    if (!label || label.length > 63) return false;
    if (label.startsWith("-") || label.endsWith("-")) return false;
  }
  return true;
}

function normalizePath(rawPath: string): string {
  if (!rawPath || rawPath === "/") return "";
  let path = rawPath;
  while (path.length > 1 && path.endsWith("/")) {
    path = path.slice(0, -1);
  }
  if (!path.startsWith("/")) {
    path = `/${path}`;
  }
  return path === "/" ? "" : path;
}

export function parseSitePattern(raw: string): NormalizedSite | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (trimmed.includes("*") || trimmed.includes("@") || /\s/.test(trimmed)) return null;

  let candidate: string;
  const schemeIdx = trimmed.indexOf("://");
  if (schemeIdx !== -1) {
    const scheme = trimmed.slice(0, schemeIdx).toLowerCase();
    if (scheme !== "http" && scheme !== "https") return null;
    candidate = trimmed;
  } else {
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx !== -1) {
      const before = trimmed.slice(0, colonIdx);
      const after = trimmed.slice(colonIdx + 1);
      if (!before.includes("/")) {
        const portPart = after.split(/[/?#]/, 1)[0] ?? "";
        if (!portPart || !/^\d+$/.test(portPart)) return null;
      }
    }
    candidate = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  let host = parsed.hostname.toLowerCase();
  while (host.endsWith(".")) {
    host = host.slice(0, -1);
  }
  if (!isValidHost(host)) return null;

  const path = normalizePath(parsed.pathname);
  return {
    host,
    path,
    canonical: path ? `${host}${path}` : host,
  };
}

export function normalizeSitePattern(raw: string): string | null {
  return parseSitePattern(raw)?.canonical ?? null;
}

export function parseBrowserUrl(raw: string): NormalizedSite | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  let host = parsed.hostname.toLowerCase();
  while (host.endsWith(".")) {
    host = host.slice(0, -1);
  }
  if (!host) return null;
  const path = normalizePath(parsed.pathname);
  return { host, path, canonical: path ? `${host}${path}` : host };
}

export function evaluateSiteDecision(urlString: string, mode: Mode, patterns: string[]): "allowed" | "blocked" {
  const parsedUrl = parseBrowserUrl(urlString);
  if (!parsedUrl) return "allowed";
  const parsedPatterns = patterns.map(parseSitePattern).filter((p): p is NormalizedSite => p !== null);

  const matched = parsedPatterns.some((pat) => {
    const hostOk = parsedUrl.host === pat.host || parsedUrl.host.endsWith(`.${pat.host}`);
    if (!hostOk) return false;
    if (!pat.path) return true;
    return parsedUrl.path === pat.path || parsedUrl.path.startsWith(`${pat.path}/`);
  });

  if (mode === "block") {
    if (parsedPatterns.length === 0) return "allowed";
    return matched ? "blocked" : "allowed";
  }
  return matched ? "allowed" : "blocked";
}

export function parseSitesText(text: string): { sites: string[]; invalid: string[] } {
  const sites: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const normalized = normalizeSitePattern(trimmed);
    if (!normalized) {
      invalid.push(trimmed);
    } else if (!seen.has(normalized)) {
      seen.add(normalized);
      sites.push(normalized);
    }
  }
  return { sites, invalid };
}

export function validateRules(raw: unknown, label = "rules"): Rules {
  if (!isRecord(raw)) throw new ValidationError(`Invalid ${label}`);
  if (!Array.isArray(raw.apps) || !Array.isArray(raw.sites)) {
    throw new ValidationError(`${label} requires apps and sites arrays`);
  }

  const apps: string[] = [];
  const seenApps = new Set<string>();
  for (const item of raw.apps) {
    if (typeof item !== "string") throw new ValidationError(`Invalid app bundle ID in ${label}`);
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 255) throw new ValidationError(`Invalid app bundle ID in ${label}`);
    if (!seenApps.has(trimmed)) {
      seenApps.add(trimmed);
      apps.push(trimmed);
    }
  }

  const sites: string[] = [];
  const seenSites = new Set<string>();
  for (const item of raw.sites) {
    if (typeof item !== "string") throw new ValidationError(`Invalid website pattern in ${label}`);
    const normalized = normalizeSitePattern(item);
    if (!normalized) throw new ValidationError(`Invalid website pattern "${item}"`);
    if (!seenSites.has(normalized)) {
      seenSites.add(normalized);
      sites.push(normalized);
    }
  }

  return { apps, sites };
}

export function validateConfig(raw: unknown): Config {
  if (!isRecord(raw)) throw new ValidationError("Invalid config");
  assertAllowedKeys(
    raw,
    ["goal", "durationMin", "mode", "apps", "sites", "categoryIds", "exclusions", "curtain"],
    "config",
  );

  if (typeof raw.goal !== "string") throw new ValidationError("Goal must be a string");
  const goal = raw.goal.trim() || "Focus";
  if (goal.length > 160) throw new ValidationError("Goal must be 160 characters or fewer");

  let durationMin: number | null;
  if (raw.durationMin === null) {
    durationMin = null;
  } else if (typeof raw.durationMin === "number" && Number.isInteger(raw.durationMin)) {
    if (raw.durationMin < 1 || raw.durationMin > 1440) {
      throw new ValidationError("Duration must be between 1 and 1440 minutes");
    }
    durationMin = raw.durationMin;
  } else {
    throw new ValidationError("Invalid durationMin");
  }

  if (typeof raw.mode !== "string" || !MODES.has(raw.mode as Mode)) {
    throw new ValidationError("Mode must be block or allow");
  }
  const mode = raw.mode as Mode;

  const rules = validateRules({ apps: raw.apps, sites: raw.sites }, "config");

  if (!Array.isArray(raw.categoryIds)) {
    throw new ValidationError("categoryIds must be an array");
  }
  const categoryIds: string[] = [];
  const seenCats = new Set<string>();
  for (const id of raw.categoryIds) {
    if (typeof id !== "string") throw new ValidationError("Invalid category ID");
    const trimmed = id.trim();
    if (!trimmed || trimmed.length > 128) throw new ValidationError("Invalid category ID");
    if (!seenCats.has(trimmed)) {
      seenCats.add(trimmed);
      categoryIds.push(trimmed);
    }
  }

  if (typeof raw.curtain !== "boolean") {
    throw new ValidationError("curtain must be a boolean");
  }

  return {
    goal,
    durationMin,
    mode,
    apps: rules.apps,
    sites: rules.sites,
    categoryIds,
    ...(raw.exclusions === undefined ? {} : { exclusions: validateRules(raw.exclusions, "config.exclusions") }),
    curtain: raw.curtain,
  };
}

export function validateArt(raw: unknown): Art {
  if (!isRecord(raw)) throw new ValidationError("Invalid art config");
  assertAllowedKeys(raw, ["folder", "museum", "intervalSec", "theme"], "art");

  let folder: string | null = null;
  if (raw.folder === null || raw.folder === undefined) {
    folder = null;
  } else if (typeof raw.folder === "string") {
    const trimmed = raw.folder.trim();
    folder = trimmed || null;
  } else {
    throw new ValidationError("Invalid art folder");
  }

  if (typeof raw.museum !== "boolean") throw new ValidationError("Invalid art.museum");
  if (raw.intervalSec !== 60 && raw.intervalSec !== 180 && raw.intervalSec !== 300 && raw.intervalSec !== 600) {
    throw new ValidationError("art.intervalSec must be 60, 180, 300, or 600");
  }
  let theme = "";
  if (raw.theme !== undefined && raw.theme !== null) {
    if (typeof raw.theme !== "string") throw new ValidationError("Invalid art.theme");
    theme = raw.theme.trim().slice(0, 120);
  }

  return {
    folder,
    museum: raw.museum,
    intervalSec: raw.intervalSec as ArtIntervalSec,
    theme,
  };
}

export function validatePlan(raw: unknown): Plan {
  if (!isRecord(raw)) throw new ValidationError("Invalid plan");
  assertAllowedKeys(raw, ["config", "effective", "art"], "plan");
  return {
    config: validateConfig(raw.config),
    effective: validateRules(raw.effective, "plan.effective"),
    art: validateArt(raw.art),
  };
}

export function combineEffectiveRules(config: Config, categories: Category[]): Rules {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const apps = new Set<string>(config.apps);
  const sites = new Set<string>(config.sites);
  for (const catId of config.categoryIds) {
    const cat = byId.get(catId);
    if (!cat) continue;
    for (const app of cat.apps) apps.add(app);
    for (const site of cat.sites) sites.add(site);
  }
  for (const id of config.exclusions?.apps ?? []) apps.delete(id);
  for (const site of config.exclusions?.sites ?? []) sites.delete(site);
  return {
    apps: Array.from(apps),
    sites: Array.from(sites),
  };
}

export function findMissingCategoryIds(categoryIds: string[], categories: Category[]): string[] {
  const validIds = new Set(categories.map((c) => c.id));
  return categoryIds.filter((id) => !validIds.has(id));
}

export function validateState(raw: unknown): State {
  if (!isRecord(raw)) throw new ValidationError("Invalid state");
  if (raw.v !== 1) throw new ValidationError(`Unsupported state version: ${String(raw.v)}`, "unsupported_version");
  if (!isValidUUID(raw.id)) throw new ValidationError("Invalid state.id");
  if (!isPosInt(raw.rev)) throw new ValidationError("Invalid state.rev");
  if (typeof raw.phase !== "string" || !PHASES.has(raw.phase as Phase)) {
    throw new ValidationError("Invalid state.phase");
  }
  const plan = validatePlan(raw.plan);
  if (!isNonNegInt(raw.startedAt)) throw new ValidationError("Invalid state.startedAt");
  if (!isNonNegInt(raw.accumulatedMs)) throw new ValidationError("Invalid state.accumulatedMs");
  if (raw.runningSince !== null && !isNonNegInt(raw.runningSince)) throw new ValidationError("Invalid runningSince");
  if (raw.endsAt !== null && !isNonNegInt(raw.endsAt)) throw new ValidationError("Invalid endsAt");
  if (raw.snoozeUntil !== null && !isNonNegInt(raw.snoozeUntil)) throw new ValidationError("Invalid snoozeUntil");
  if (!isNonNegInt(raw.blockedCount)) throw new ValidationError("Invalid blockedCount");
  if (raw.endedAt !== null && !isNonNegInt(raw.endedAt)) throw new ValidationError("Invalid endedAt");
  if (raw.reason !== null && (typeof raw.reason !== "string" || !END_REASONS.has(raw.reason as EndReason))) {
    throw new ValidationError("Invalid reason");
  }
  const terminal = raw.phase === "completed" || raw.phase === "canceled";
  if (
    (raw.phase === "running") !== (raw.runningSince !== null) ||
    (raw.phase === "running" && plan.config.durationMin !== null) !== (raw.endsAt !== null) ||
    terminal !== (raw.endedAt !== null) ||
    terminal !== (raw.reason !== null)
  ) {
    throw new ValidationError("Inconsistent phase and timer fields");
  }
  if (typeof raw.curtainVisible !== "boolean") throw new ValidationError("Invalid curtainVisible");
  if (!Array.isArray(raw.warnings) || !raw.warnings.every((w) => typeof w === "string")) {
    throw new ValidationError("Invalid warnings");
  }

  return {
    v: 1,
    id: raw.id,
    rev: raw.rev,
    phase: raw.phase as Phase,
    plan,
    startedAt: raw.startedAt,
    accumulatedMs: raw.accumulatedMs,
    runningSince: raw.runningSince,
    endsAt: raw.endsAt,
    snoozeUntil: raw.snoozeUntil,
    blockedCount: raw.blockedCount,
    endedAt: raw.endedAt,
    reason: raw.reason as EndReason | null,
    curtainVisible: raw.curtainVisible,
    warnings: [...raw.warnings],
  };
}

export function validateRequestV1(raw: unknown): RequestV1 {
  if (!isRecord(raw)) throw new ValidationError("Invalid request");
  if (raw.v !== 1) throw new ValidationError(`Unsupported request version: ${String(raw.v)}`, "unsupported_version");
  if (!isValidUUID(raw.requestId)) throw new ValidationError("Invalid requestId");
  if (!isValidUUID(raw.sessionId)) throw new ValidationError("Invalid sessionId");
  if (!isPosInt(raw.expiresAt)) throw new ValidationError("Invalid expiresAt");
  if (typeof raw.op !== "string") throw new ValidationError("Invalid op");

  const base = {
    v: 1 as const,
    requestId: raw.requestId,
    sessionId: raw.sessionId,
    expiresAt: raw.expiresAt,
  };

  switch (raw.op) {
    case "start":
      assertAllowedKeys(raw, ["v", "requestId", "sessionId", "expiresAt", "op", "plan"], "start request");
      return { ...base, op: "start", plan: validatePlan(raw.plan) };
    case "edit":
      assertAllowedKeys(raw, ["v", "requestId", "sessionId", "expiresAt", "op", "plan", "expectedRev"], "edit request");
      if (!isPosInt(raw.expectedRev)) throw new ValidationError("Invalid expectedRev");
      return { ...base, op: "edit", plan: validatePlan(raw.plan), expectedRev: raw.expectedRev };
    case "curtain":
      assertAllowedKeys(raw, ["v", "requestId", "sessionId", "expiresAt", "op", "enabled"], "curtain request");
      if (typeof raw.enabled !== "boolean") throw new ValidationError("Invalid enabled");
      return { ...base, op: "curtain", enabled: raw.enabled };
    case "pause":
    case "resume":
    case "complete":
    case "cancel":
    case "snooze":
      assertAllowedKeys(raw, ["v", "requestId", "sessionId", "expiresAt", "op"], `${raw.op} request`);
      return { ...base, op: raw.op };
    default:
      throw new ValidationError(`Unknown op: ${raw.op}`);
  }
}

export function validateAck(raw: unknown): Ack {
  if (!isRecord(raw)) throw new ValidationError("Invalid ack");
  if (raw.v !== 1) throw new ValidationError(`Unsupported ack version: ${String(raw.v)}`, "unsupported_version");
  if (!isValidUUID(raw.requestId)) throw new ValidationError("Invalid ack.requestId");
  if (typeof raw.ok !== "boolean") throw new ValidationError("Invalid ack.ok");
  if (raw.ok) {
    return { v: 1, requestId: raw.requestId, ok: true, state: validateState(raw.state) };
  }
  if (typeof raw.error !== "string" || !FAILURES.has(raw.error as Failure)) {
    throw new ValidationError("Invalid ack.error");
  }
  return { v: 1, requestId: raw.requestId, ok: false, error: raw.error as Failure };
}

export function validateEventV1(raw: unknown): EventV1 {
  if (!isRecord(raw)) throw new ValidationError("Invalid event");
  if (raw.v !== 1) throw new ValidationError(`Unsupported event version: ${String(raw.v)}`, "unsupported_version");
  if (!isValidUUID(raw.sessionId)) throw new ValidationError("Invalid event.sessionId");
  if (!isPosInt(raw.rev)) throw new ValidationError("Invalid event.rev");
  if (raw.eventId !== `${raw.sessionId}-${raw.rev}`) throw new ValidationError("Invalid event.eventId");
  if (!isNonNegInt(raw.at)) throw new ValidationError("Invalid event.at");
  if (typeof raw.event !== "string" || !EVENT_NAMES.has(raw.event as EventName)) {
    throw new ValidationError("Invalid event.event");
  }
  if (typeof raw.goal !== "string") throw new ValidationError("Invalid event.goal");
  if (!isNonNegInt(raw.elapsedMs)) throw new ValidationError("Invalid event.elapsedMs");
  if (!isNonNegInt(raw.blockedCount)) throw new ValidationError("Invalid event.blockedCount");
  if (raw.resource !== undefined && raw.resource !== "app" && raw.resource !== "site") {
    throw new ValidationError("Invalid event.resource");
  }

  const out: EventV1 = {
    v: 1,
    eventId: raw.eventId,
    sessionId: raw.sessionId,
    rev: raw.rev,
    at: raw.at,
    event: raw.event as EventName,
    goal: raw.goal,
    elapsedMs: raw.elapsedMs,
    blockedCount: raw.blockedCount,
  };
  if (raw.resource !== undefined) {
    out.resource = raw.resource;
  }
  return out;
}

export function validateHealth(raw: unknown): Health {
  if (!isRecord(raw)) throw new ValidationError("Invalid health");
  if (!isValidUUID(raw.id)) throw new ValidationError("Invalid health.id");
  if (!isPosInt(raw.pid)) throw new ValidationError("Invalid health.pid");
  if (!isNonNegInt(raw.at)) throw new ValidationError("Invalid health.at");
  return { id: raw.id, pid: raw.pid, at: raw.at };
}

export function isSelfRaycastExtension(ownerOrAuthorName: string, extensionName: string): boolean {
  return (
    ownerOrAuthorName.trim().toLowerCase() === SELF_EXTENSION_OWNER &&
    extensionName.trim().toLowerCase() === SELF_EXTENSION_NAME
  );
}

export function isSelfDeeplink(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "raycast:" || !parsed.host || parsed.username || parsed.password) return true;
    const [owner, name] = decodeURIComponent(parsed.pathname).split("/").filter(Boolean);
    return parsed.hostname.toLowerCase() === "extensions" && isSelfRaycastExtension(owner ?? "", name ?? "");
  } catch {
    return true;
  }
}

export function validateHookTarget(raw: unknown): Target {
  if (!isRecord(raw) || typeof raw.kind !== "string") {
    throw new ValidationError("Invalid hook target");
  }
  switch (raw.kind) {
    case "extension": {
      assertAllowedKeys(raw, ["kind", "ownerOrAuthorName", "extensionName", "name"], "extension target");
      const owner = typeof raw.ownerOrAuthorName === "string" ? raw.ownerOrAuthorName.trim() : "";
      const ext = typeof raw.extensionName === "string" ? raw.extensionName.trim() : "";
      const name = typeof raw.name === "string" ? raw.name.trim() : "";
      if (!owner || !ext || !name) throw new ValidationError("Extension target requires owner, extension, and command");
      if (isSelfRaycastExtension(owner, ext)) {
        throw new ValidationError("Hooks cannot target Deep Work Focus itself");
      }
      return { kind: "extension", ownerOrAuthorName: owner, extensionName: ext, name };
    }
    case "deeplink": {
      assertAllowedKeys(raw, ["kind", "url"], "deeplink target");
      const url = typeof raw.url === "string" ? raw.url.trim() : "";
      if (!url.startsWith("raycast://") || /\s/.test(url)) {
        throw new ValidationError("Deeplink must start with raycast:// and contain no whitespace");
      }
      if (isSelfDeeplink(url)) {
        throw new ValidationError("Hooks cannot target Deep Work Focus deeplinks");
      }
      return { kind: "deeplink", url };
    }
    case "shortcut": {
      assertAllowedKeys(raw, ["kind", "name"], "shortcut target");
      const name = typeof raw.name === "string" ? raw.name.trim() : "";
      if (!name || name.length > 200) throw new ValidationError("Shortcut name is required");
      return { kind: "shortcut", name };
    }
    case "applescript":
    case "shell": {
      assertAllowedKeys(raw, ["kind", "source"], `${raw.kind} target`);
      const source = typeof raw.source === "string" ? raw.source : "";
      if (!source.trim() || source.length > 32768) {
        throw new ValidationError(`${raw.kind} source is required`);
      }
      return { kind: raw.kind, source };
    }
    default:
      throw new ValidationError(`Unknown hook target kind: ${raw.kind}`);
  }
}

export function validateHook(raw: unknown): Hook {
  if (!isRecord(raw)) throw new ValidationError("Invalid hook");
  assertAllowedKeys(raw, ["id", "name", "enabled", "event", "target"], "hook");
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!id || !name || name.length > 120) throw new ValidationError("Hook requires valid id and name");
  if (typeof raw.enabled !== "boolean") throw new ValidationError("Hook enabled must be boolean");
  if (typeof raw.event !== "string" || !EVENT_NAMES.has(raw.event as EventName)) {
    throw new ValidationError("Invalid hook event");
  }
  const target = validateHookTarget(raw.target);
  return { id, name, enabled: raw.enabled, event: raw.event as EventName, target };
}

export function validateCategory(raw: unknown): Category {
  if (!isRecord(raw)) throw new ValidationError("Invalid category");
  assertAllowedKeys(raw, ["id", "name", "builtin", "apps", "sites"], "category");
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!id || !name || name.length > 120) throw new ValidationError("Category requires valid id and name");
  if (typeof raw.builtin !== "boolean") throw new ValidationError("Category builtin must be boolean");
  const rules = validateRules({ apps: raw.apps, sites: raw.sites }, "category");
  return { id, name, builtin: raw.builtin, apps: rules.apps, sites: rules.sites };
}

export function validatePreset(raw: unknown): Preset {
  if (!isRecord(raw)) throw new ValidationError("Invalid preset");
  assertAllowedKeys(raw, ["id", "name", "config", "art"], "preset");
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!id || !name || name.length > 120) throw new ValidationError("Preset requires valid id and name");
  const preset: Preset = { id, name, config: validateConfig(raw.config) };
  if (raw.art !== undefined && raw.art !== null) preset.art = validateArt(raw.art);
  return preset;
}

export function validateCatalog(raw: unknown): Catalog {
  if (!isRecord(raw)) throw new ValidationError("Invalid catalog");
  if (raw.v !== 1) throw new ValidationError(`Unsupported catalog version: ${String(raw.v)}`, "unsupported_version");
  if (!isPosInt(raw.rev)) throw new ValidationError("Invalid catalog.rev");
  if (!Array.isArray(raw.categories) || !Array.isArray(raw.presets) || !Array.isArray(raw.hooks)) {
    throw new ValidationError("Catalog requires categories, presets, and hooks arrays");
  }
  return {
    v: 1,
    rev: raw.rev,
    categories: raw.categories.map(validateCategory),
    presets: raw.presets.map(validatePreset),
    hooks: raw.hooks.map(validateHook),
  };
}

export function validateCallbackLaunchOptions(raw: unknown): NonNullable<ApiContext["callbackLaunchOptions"]> {
  if (!isRecord(raw)) throw new ValidationError("Invalid callbackLaunchOptions");
  assertAllowedKeys(
    raw,
    ["name", "type", "ownerOrAuthorName", "extensionName", "arguments", "context"],
    "callbackLaunchOptions",
  );

  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const owner = typeof raw.ownerOrAuthorName === "string" ? raw.ownerOrAuthorName.trim() : "";
  const ext = typeof raw.extensionName === "string" ? raw.extensionName.trim() : "";
  if (!name || !owner || !ext) {
    throw new ValidationError("callbackLaunchOptions must specify ownerOrAuthorName, extensionName, and name");
  }
  if (isSelfRaycastExtension(owner, ext)) {
    throw new ValidationError("callbackLaunchOptions cannot target Deep Work Focus itself");
  }
  if (
    ![owner, ext, name].every((part) => /^[a-z0-9_.-]+$/i.test(part)) ||
    (raw.type !== undefined && raw.type !== "userInitiated" && raw.type !== "background") ||
    (raw.context !== undefined && !isRecord(raw.context)) ||
    (raw.arguments !== undefined && !isRecord(raw.arguments))
  ) {
    throw new ValidationError("Invalid callback destination or options");
  }
  // Disallow nested callbacks
  if (isRecord(raw.context) && "callbackLaunchOptions" in raw.context) {
    throw new ValidationError("Nested callbackLaunchOptions are disallowed");
  }
  return {
    ...raw,
    type: raw.type ?? "userInitiated",
    ownerOrAuthorName: owner,
    extensionName: ext,
    name,
  } as NonNullable<ApiContext["callbackLaunchOptions"]>;
}

export function validateApiContext(raw: unknown): ApiContext {
  if (!isRecord(raw)) throw new ValidationError("Invalid API context");
  if (raw.v !== 1) throw new ValidationError(`Unsupported API version: ${String(raw.v)}`, "unsupported_version");
  if (!isValidUUID(raw.requestId)) throw new ValidationError("Invalid API requestId");
  if (typeof raw.action !== "string") throw new ValidationError("Missing API action");

  let callbackLaunchOptions: ApiContext["callbackLaunchOptions"];
  if (raw.callbackLaunchOptions !== undefined) {
    callbackLaunchOptions = validateCallbackLaunchOptions(raw.callbackLaunchOptions);
  }

  if (raw.action === "start") {
    assertAllowedKeys(
      raw,
      ["v", "requestId", "action", "presetId", "config", "callbackLaunchOptions"],
      "start API context",
    );
    if (raw.presetId !== undefined && raw.config !== undefined) {
      throw new ValidationError("Cannot pass both presetId and config to start");
    }
    let presetId: string | undefined;
    if (raw.presetId !== undefined) {
      if (typeof raw.presetId !== "string" || !raw.presetId.trim()) {
        throw new ValidationError("Invalid presetId");
      }
      presetId = raw.presetId.trim();
    }
    let config: Config | undefined;
    if (raw.config !== undefined) {
      config = validateConfig(raw.config);
    }
    return {
      v: 1,
      requestId: raw.requestId,
      action: "start",
      ...(presetId !== undefined ? { presetId } : {}),
      ...(config !== undefined ? { config } : {}),
      ...(callbackLaunchOptions !== undefined ? { callbackLaunchOptions } : {}),
    };
  }

  const controlActions = new Set(["stop", "complete", "cancel", "toggle", "pause", "resume", "status"]);
  if (!controlActions.has(raw.action)) {
    throw new ValidationError(`Unknown API action: ${raw.action}`);
  }
  assertAllowedKeys(raw, ["v", "requestId", "action", "callbackLaunchOptions"], `${raw.action} API context`);
  return {
    v: 1,
    requestId: raw.requestId,
    action: raw.action as "stop" | "complete" | "cancel" | "toggle" | "pause" | "resume" | "status",
    ...(callbackLaunchOptions !== undefined ? { callbackLaunchOptions } : {}),
  };
}

export function validateResultV1(raw: unknown): ResultV1 {
  if (!isRecord(raw)) throw new ValidationError("Invalid API result");
  if (raw.v !== 1) throw new ValidationError(`Unsupported API result version`, "unsupported_version");
  if (!isValidUUID(raw.requestId)) throw new ValidationError("Invalid result.requestId");
  if (typeof raw.ok !== "boolean") throw new ValidationError("Invalid result.ok");
  if (!raw.ok) {
    if (typeof raw.error !== "string" || !FAILURES.has(raw.error as Failure)) {
      throw new ValidationError("Invalid result.error");
    }
    return { v: 1, requestId: raw.requestId, ok: false, error: raw.error as Failure };
  }
  if (raw.status === null) {
    return { v: 1, requestId: raw.requestId, ok: true, status: null };
  }
  if (!isRecord(raw.status)) throw new ValidationError("Invalid result.status");
  assertAllowedKeys(
    raw.status,
    ["id", "phase", "endsAt", "elapsedMs", "blockedCount", "snoozeUntil", "curtainVisible"],
    "status",
  );
  if (
    !isValidUUID(raw.status.id) ||
    typeof raw.status.phase !== "string" ||
    !PHASES.has(raw.status.phase as Phase) ||
    (raw.status.endsAt !== null && !isNonNegInt(raw.status.endsAt)) ||
    !isNonNegInt(raw.status.elapsedMs) ||
    !isNonNegInt(raw.status.blockedCount) ||
    (raw.status.snoozeUntil !== null && !isNonNegInt(raw.status.snoozeUntil)) ||
    typeof raw.status.curtainVisible !== "boolean"
  ) {
    throw new ValidationError("Invalid status fields");
  }
  return {
    v: 1,
    requestId: raw.requestId,
    ok: true,
    status: {
      id: raw.status.id,
      phase: raw.status.phase as Phase,
      endsAt: raw.status.endsAt,
      elapsedMs: raw.status.elapsedMs,
      blockedCount: raw.status.blockedCount,
      snoozeUntil: raw.status.snoozeUntil,
      curtainVisible: raw.status.curtainVisible,
    },
  };
}
