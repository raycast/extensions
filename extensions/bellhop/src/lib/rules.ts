import {
  identifierKey,
  normalizeIdentifiers,
  parseKeepList,
} from "./identifiers.ts";

/**
 * An identifier with an optional exclusive expiration in Unix milliseconds. An omitted
 * expiration means permanent.
 */
export interface Rule {
  identifier: string;
  until?: number;
}
/**
 * Supported single-app edits. Bulk operations exclude removal and only extend
 * protection.
 */
export type Duration = "hour" | "tomorrow" | "always" | "remove";

/** Reject malformed protection data before any ordinary clear or write can discard it. */
function unreadable(): never {
  throw new Error(
    "Cannot read protected apps. Retry or reset protection in Clear Notifications by App.",
  );
}

/** Preserve the original string array until temporary protections are added.
 * New records use an object so an older extension refuses to clear them. */
export function readRules(
  stored: string | undefined,
  now = Date.now(),
): Rule[] {
  if (stored === undefined) return [];
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return unreadable();
  }
  if (Array.isArray(value))
    return parseKeepList(stored).map((identifier) => ({ identifier }));
  if (
    !value ||
    typeof value !== "object" ||
    !("version" in value) ||
    value.version !== 2 ||
    !("rules" in value) ||
    !Array.isArray(value.rules)
  )
    return unreadable();
  const result: Rule[] = [];
  const seen = new Set<string>();
  for (const rule of value.rules as unknown[]) {
    if (
      !rule ||
      typeof rule !== "object" ||
      !("identifier" in rule) ||
      typeof rule.identifier !== "string" ||
      normalizeIdentifiers([rule.identifier])[0] !== rule.identifier
    )
      return unreadable();
    const key = identifierKey(rule.identifier);
    if (seen.has(key)) return unreadable();
    seen.add(key);
    if ("until" in rule) {
      if (
        typeof rule.until !== "number" ||
        !Number.isSafeInteger(rule.until) ||
        rule.until <= 0
      )
        return unreadable();
      if (rule.until > now)
        result.push({ identifier: rule.identifier, until: rule.until });
    } else result.push({ identifier: rule.identifier });
  }
  return result;
}

/** Apply an explicit row edit. A deliberate single-app change may shorten protection. */
export function updateRules(
  rules: Rule[],
  identifier: string,
  duration: Duration,
  now = new Date(),
): string {
  return editRules(rules, [identifier], duration, now, false);
}

/** Batch edits are additive: temporary protection never shortens an existing
 * rule. A single, explicit edit on the app row may replace its own duration. */
export function editRules(
  rules: Rule[],
  identifiers: string[],
  duration: Duration,
  now = new Date(),
  extendOnly = true,
): string {
  const valid = normalizeIdentifiers(identifiers);
  if (
    !valid.length ||
    valid.length !== identifiers.length ||
    valid.some((id, i) => id !== identifiers[i])
  )
    throw new Error("Invalid application identifier.");
  const byKey = new Map(
    rules.map((rule) => [identifierKey(rule.identifier), rule]),
  );
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  const until =
    duration === "hour"
      ? now.getTime() + 3_600_000
      : duration === "tomorrow"
        ? tomorrow.getTime()
        : undefined;
  for (const identifier of valid) {
    const key = identifierKey(identifier);
    const prior = byKey.get(key);
    if (duration === "remove") byKey.delete(key);
    else if (
      !extendOnly ||
      !prior ||
      until === undefined ||
      (prior.until !== undefined && prior.until < until)
    ) {
      byKey.delete(key);
      byKey.set(key, { identifier, until });
    }
  }
  const remaining = [...byKey.values()];
  return JSON.stringify(
    remaining.some((r) => r.until !== undefined)
      ? { version: 2, rules: remaining }
      : remaining.map((r) => r.identifier),
  );
}

/**
 * Reject missing identifiers and Raycast itself. An uncertain target must stop an
 * except-current clear.
 */
export function frontmostIdentifier(bundleId?: string): string {
  if (
    !bundleId ||
    normalizeIdentifiers([bundleId])[0] !== bundleId ||
    /^com\.raycast\.macos(?:\.|$)/i.test(bundleId)
  ) {
    throw new Error(
      "Cannot identify the current app. Focus an app and try again.",
    );
  }
  return bundleId;
}
