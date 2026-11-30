import { basename } from "node:path";

export type Automation = {
  id: string;
  name: string;
  prompt: string;
  /** The shell command Orca runs before a run; the run is skipped when it fails. */
  precheck: string | null;
  enabled: boolean;
  agentId: string;
  model: string | null;
  effort: string | null;
  surface: string | null;
  extraAgentArgs: string | null;
  rrule: string | null;
  scheduleLabel: string;
  timezone: string | null;
  nextRunAt: number | null;
  lastRunAt: number | null;
  lastRunStatus: string | null;
  targetLabel: string | null;
  targetPath: string | null;
  workspaceMode: string | null;
  reuseSession: boolean;
};

/** What `items[].usageSummary` of the list carries about the newest run. */
type UsageSummary = {
  lastRunStatus: string | null;
  lastRunAt: number | null;
};

const UNTITLED = "Untitled Automation";

const DAY_LABELS: Record<string, string> = {
  MO: "Mon",
  TU: "Tue",
  WE: "Wed",
  TH: "Thu",
  FR: "Fri",
  SA: "Sat",
  SU: "Sun",
};

const WEEKDAYS = "MO,TU,WE,TH,FR";
const WEEKENDS = "SA,SU";

/** Les clés que formatRrule sait mettre en mots, par fréquence. */
const ALLOWED_KEYS: Record<string, Set<string>> = {
  MINUTELY: new Set(["FREQ", "INTERVAL"]),
  HOURLY: new Set(["FREQ", "INTERVAL", "BYMINUTE"]),
  DAILY: new Set(["FREQ", "INTERVAL", "BYHOUR", "BYMINUTE"]),
  WEEKLY: new Set(["FREQ", "INTERVAL", "BYDAY", "BYHOUR", "BYMINUTE"]),
  MONTHLY: new Set(["FREQ", "INTERVAL", "BYMONTHDAY", "BYHOUR", "BYMINUTE"]),
};

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

const asString = (value: unknown): string =>
  typeof value === "string" ? value : "";

const asNullableString = (value: unknown): string | null => {
  const trimmed = asString(value).trim();
  return trimmed ? trimmed : null;
};

const asNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function formatClock(hour: number, minute: number): string {
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  const paddedMinute = String(minute).padStart(2, "0");
  return `${displayHour}:${paddedMinute} ${period}`;
}

function parseIntField(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  return Number.parseInt(raw, 10);
}

/**
 * Words for the common RFC 5545 rules Orca saves ("Daily at 4:30 PM"). A rule
 * this does not cover is shown as it is, which beats guessing at its meaning.
 */
export function formatRrule(rrule: string): string {
  const trimmed = rrule.trim();
  if (!trimmed) return "Manual";

  const parts = new Map<string, string>();
  for (const token of trimmed.split(";")) {
    const [key, value] = token.split("=");
    if (key && value) {
      parts.set(key.trim().toUpperCase(), value.trim().toUpperCase());
    }
  }

  const freq = parts.get("FREQ");
  // Une clé ou une valeur que ce formateur ignorerait changerait le sens de la
  // règle (BYDAY sur un DAILY, BYHOUR=9,17…) : dans ce cas, la règle brute.
  const allowedKeys = ALLOWED_KEYS[freq ?? ""];
  if (!allowedKeys || [...parts.keys()].some((key) => !allowedKeys.has(key))) {
    return trimmed;
  }
  for (const key of ["INTERVAL", "BYHOUR", "BYMINUTE", "BYMONTHDAY"]) {
    const value = parts.get(key);
    if (value !== undefined && parseIntField(value) === null) return trimmed;
  }
  const byDayCodes = parts.get("BYDAY")?.split(",");
  if (byDayCodes?.some((code) => !(code in DAY_LABELS))) return trimmed;

  const interval = parseIntField(parts.get("INTERVAL")) ?? 1;
  const hour = parseIntField(parts.get("BYHOUR"));
  const minute = parseIntField(parts.get("BYMINUTE")) ?? 0;
  const timeSuffix = hour !== null ? ` at ${formatClock(hour, minute)}` : "";

  if (freq === "MINUTELY") {
    return interval === 1 ? "Every minute" : `Every ${interval} minutes`;
  }

  if (freq === "HOURLY") {
    const base = interval === 1 ? "Hourly" : `Every ${interval} hours`;
    return minute > 0 ? `${base} at :${String(minute).padStart(2, "0")}` : base;
  }

  if (freq === "DAILY") {
    const base = interval === 1 ? "Daily" : `Every ${interval} days`;
    return `${base}${timeSuffix}`;
  }

  if (freq === "WEEKLY") {
    const byDay = parts.get("BYDAY");
    if (interval === 1 && byDay === WEEKDAYS) return `Weekdays${timeSuffix}`;
    if (interval === 1 && byDay === WEEKENDS) return `Weekends${timeSuffix}`;
    const days = byDay
      ? byDay
          .split(",")
          .map((code) => DAY_LABELS[code] ?? code)
          .join(", ")
      : "";
    if (interval === 1 && days) return `${days}${timeSuffix}`;
    const base = interval === 1 ? "Weekly" : `Every ${interval} weeks`;
    return `${base}${days ? ` (${days})` : ""}${timeSuffix}`;
  }

  if (freq === "MONTHLY") {
    const monthDay = parseIntField(parts.get("BYMONTHDAY"));
    const base = interval === 1 ? "Monthly" : `Every ${interval} months`;
    return `${base}${monthDay !== null ? ` on day ${monthDay}` : ""}${timeSuffix}`;
  }

  return trimmed;
}

/**
 * What the automation acts on. A bot automation carries no project, and the
 * list gives its bot by id only, so it is labelled as a bot and nothing more.
 */
function extractTarget(raw: Record<string, unknown>): {
  label: string | null;
  path: string | null;
} {
  const runContext = asRecord(raw.runContext);
  const sourceContext = asRecord(raw.sourceContext);
  const providerIdentity = asRecord(sourceContext.providerIdentity);

  const path = asNullableString(runContext.path);
  if (asNullableString(asRecord(raw.bot).botId)) {
    return { label: "Bot", path };
  }

  const repoName = asNullableString(providerIdentity.repo);
  if (repoName) return { label: repoName, path };

  if (path) return { label: basename(path) || path, path };

  const projectId =
    asNullableString(runContext.projectId) ?? asNullableString(raw.projectId);
  return { label: projectId, path };
}

/**
 * Orca blanks the schedule of an automation that only starts on events, and a
 * wait (`once`) runs a single time, so neither has a rule to put in words.
 */
function extractScheduleLabel(
  raw: Record<string, unknown>,
  rrule: string | null,
): string {
  if (rrule) return formatRrule(rrule);
  if (Array.isArray(raw.on) && raw.on.length > 0) return "Event-triggered";
  if (typeof raw.once === "object" && raw.once !== null) return "One-time";
  return "Manual";
}

function parseUsageById(
  result: Record<string, unknown>,
): Map<string, UsageSummary> {
  const map = new Map<string, UsageSummary>();
  if (!Array.isArray(result.items)) return map;

  for (const rawItem of result.items) {
    const item = asRecord(rawItem);
    const id = asNullableString(item.automationId);
    const summary = asRecord(item.usageSummary);
    if (!id || Object.keys(summary).length === 0) continue;
    map.set(id, {
      lastRunStatus: asNullableString(summary.lastRunStatus),
      lastRunAt: asNumber(summary.lastRunAt),
    });
  }
  return map;
}

export function parseAutomation(
  rawInput: unknown,
  usage?: UsageSummary,
): Automation | null {
  const raw = asRecord(rawInput);
  const id = asNullableString(raw.id);
  if (!id) return null;

  const launchPrefs = asRecord(raw.launchPreferences);
  const launchSetup = asRecord(raw.launchSetup);
  const setupPrefs = asRecord(launchSetup.launchPreferences);
  const prefsOptions = asRecord(launchPrefs.options);
  const setupOptions = asRecord(setupPrefs.options);

  const rrule = asNullableString(raw.rrule);
  const { label: targetLabel, path: targetPath } = extractTarget(raw);

  return {
    id,
    name: asNullableString(raw.name) ?? UNTITLED,
    prompt: asString(raw.prompt),
    // Orca saves the precheck as { command, timeoutSeconds }.
    precheck: asNullableString(asRecord(raw.precheck).command),
    enabled: raw.enabled !== false,
    agentId: asNullableString(raw.agentId) ?? "",
    model:
      asNullableString(launchPrefs.model) ?? asNullableString(setupPrefs.model),
    effort:
      asNullableString(prefsOptions.effort) ??
      asNullableString(setupOptions.effort),
    surface:
      asNullableString(raw.surface) ?? asNullableString(launchSetup.surface),
    extraAgentArgs: asNullableString(raw.extraAgentArgs),
    rrule,
    scheduleLabel: extractScheduleLabel(raw, rrule),
    timezone: asNullableString(raw.timezone),
    nextRunAt: asNumber(raw.nextRunAt),
    lastRunAt: asNumber(raw.lastRunAt) ?? usage?.lastRunAt ?? null,
    lastRunStatus: usage?.lastRunStatus ?? null,
    targetLabel,
    targetPath,
    workspaceMode: asNullableString(raw.workspaceMode),
    reuseSession: raw.reuseSession === true,
  };
}

/** The result of `orca automations list`, with each automation's `usageSummary` joined on its id. */
export function parseAutomationList(result: unknown): Automation[] {
  const record = asRecord(result);
  if (!Array.isArray(record.automations)) return [];

  const usageById = parseUsageById(record);
  const automations: Automation[] = [];
  for (const raw of record.automations) {
    const id = asNullableString(asRecord(raw).id);
    const parsed = parseAutomation(raw, id ? usageById.get(id) : undefined);
    if (parsed) automations.push(parsed);
  }
  return automations;
}

/** The result of `orca automations show`. */
export function parseAutomationShow(
  result: unknown,
  existingUsage?: UsageSummary,
): Automation | null {
  return parseAutomation(asRecord(result).automation, existingUsage);
}

export type AutomationSection = "enabled" | "disabled";

/** Enabled automations first, then disabled, each by name; a section with nothing in it is left out. */
export function groupAutomationsByStatus(automations: Automation[]): {
  section: AutomationSection;
  title: string;
  automations: Automation[];
}[] {
  const byName = (a: Automation, b: Automation) =>
    a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  const enabled = automations.filter((item) => item.enabled).sort(byName);
  const disabled = automations.filter((item) => !item.enabled).sort(byName);

  const groups: {
    section: AutomationSection;
    title: string;
    automations: Automation[];
  }[] = [];
  if (enabled.length > 0) {
    groups.push({ section: "enabled", title: "Enabled", automations: enabled });
  }
  if (disabled.length > 0) {
    groups.push({
      section: "disabled",
      title: "Disabled",
      automations: disabled,
    });
  }
  return groups;
}
