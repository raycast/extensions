import { Cache, getPreferenceValues, LocalStorage } from "@raycast/api";
import type { Connection } from "@salesforce/core";
import { getConnection, getEnhancedOrgDetails, isSalesforceId, SalesforceUser, searchUsers } from "./sfdx";
import { withTimeout } from "./utils";
import { classifyWidgetError, getCurrentUserId, resolveWidgetOrg, WidgetOrg } from "./widget-org";

/**
 * Shared plumbing for the Raycast AI tools in src/tools: pick the org, label every answer with it, and
 * turn failures into short messages the model can pass on. All tools here only read.
 */

/** Every tool answer names the org it came from, so the AI can say which org it answered from. */
export interface ToolOrgInfo {
  /** The user's label for the org, else its alias, else its username. */
  org: string;
  username: string;
  /** The signed-in user's Salesforce ID, for "my" questions (OwnerId = userId). Missing if it couldn't be read. */
  userId?: string;
  /** "Production", "Sandbox", "Developer Edition" or "Scratch Org"; "Unknown" when it couldn't be read. */
  orgType: string;
  instanceUrl: string;
}

const ORG_TYPE_KEY_PREFIX = "org-type:";
const ORG_TYPE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const QUERY_TIMEOUT_MS = 20_000;

/** Org type, cached per username for a week (`org-type:<username>`), since it practically never changes. */
export async function getOrgType(target: string, username: string): Promise<string> {
  const key = `${ORG_TYPE_KEY_PREFIX}${username}`;
  try {
    const cached = await LocalStorage.getItem<string>(key);
    if (cached) {
      const parsed = JSON.parse(cached) as { value?: string; fetchedAt?: number };
      if (parsed.value && parsed.fetchedAt && Date.now() - parsed.fetchedAt < ORG_TYPE_TTL_MS) return parsed.value;
    }
  } catch {
    // Unreadable cache entry: fetch again.
  }
  try {
    const details = await getEnhancedOrgDetails(target);
    const value = details.orgType ?? "Unknown";
    await LocalStorage.setItem(key, JSON.stringify({ value, fetchedAt: Date.now() }));
    return value;
  } catch {
    return "Unknown";
  }
}

/** Plain-language error for the model, e.g. "Login expired for org X; log in again in Manage Salesforce Orgs". */
export function toolErrorMessage(error: unknown, orgName?: string): string {
  const org = orgName ? ` "${orgName}"` : "";
  const message = error instanceof Error ? error.message : String(error);
  switch (classifyWidgetError(error)) {
    case "no-org":
      return "No default Salesforce org is set. Name an org, or set a default in QuickForce's Manage Salesforce Orgs.";
    case "org-not-found":
      return `${message}. Call list-orgs to see the orgs that are logged in.`;
    case "auth-expired":
      return `The login for org${org} has expired. Log in again from QuickForce's Manage Salesforce Orgs.`;
    case "offline":
      return `Couldn't reach Salesforce for org${org}: check the internet connection. (${message})`;
    default:
      return message;
  }
}

/**
 * Resolve the org (blank = the sf CLI default org), run `fn` with it, and return `{ ...result, ...orgInfo }`. The
 * org fields come last so a tool's result can never replace them: `userId` must always be the signed-in user,
 * because the model uses it for "my" questions.
 * Errors are rethrown with a message the model can relay.
 */
export async function withToolOrg<T extends object>(
  orgInput: string | undefined,
  fn: (org: WidgetOrg, conn: Connection) => Promise<T>,
): Promise<ToolOrgInfo & T> {
  let resolved: WidgetOrg | undefined;
  try {
    resolved = await resolveWidgetOrg(orgInput);
    const conn = await getConnection(resolved.target);
    const [orgType, userId, result] = await Promise.all([
      getOrgType(resolved.target, resolved.org.username),
      // Cached per username after the first call; never fails the tool.
      getCurrentUserId(resolved.target, resolved.org.username).catch(() => undefined),
      withTimeout(fn(resolved, conn), QUERY_TIMEOUT_MS, "Salesforce request"),
    ]);
    return {
      ...result,
      org: resolved.label,
      username: resolved.org.username,
      userId,
      orgType,
      instanceUrl: resolved.org.instanceUrl,
    };
  } catch (error) {
    throw new Error(toolErrorMessage(error, resolved?.label ?? orgInput));
  }
}

/** Salesforce's own error code and message, e.g. "INVALID_FIELD: No such column 'Foo' on entity 'Account'". */
export function salesforceErrorText(error: unknown): string {
  if (error && typeof error === "object") {
    const { errorCode, message } = error as { errorCode?: unknown; message?: unknown };
    const text = typeof message === "string" ? message : String(error);
    return typeof errorCode === "string" && !text.startsWith(errorCode) ? `${errorCode}: ${text}` : text;
  }
  return String(error);
}

// ---------- Query results ----------

export const MAX_ROWS = 200;
const MAX_TEXT = 500;

/** Cut long text so a few rich-text fields can't flood the model's context. */
export function truncateValue(value: unknown): unknown {
  if (typeof value === "string" && value.length > MAX_TEXT) {
    return `${value.slice(0, MAX_TEXT)}… (${value.length} characters)`;
  }
  return value;
}

/**
 * Flatten a SOQL record: drop `attributes`, turn `Owner: { Name }` into `"Owner.Name"`, and list child
 * subquery rows as arrays of flattened records.
 */
export function flattenRecord(record: Record<string, unknown>, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === "attributes") continue;
    const name = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested = value as Record<string, unknown>;
      if (Array.isArray(nested.records)) {
        out[name] = (nested.records as Record<string, unknown>[]).slice(0, 20).map((r) => flattenRecord(r));
      } else {
        Object.assign(out, flattenRecord(nested, name));
      }
    } else {
      out[name] = truncateValue(value);
    }
  }
  return out;
}

/** Remove parenthesised parts (subqueries, function calls) so checks only see the outer query. */
function outerQuery(soql: string): string {
  let text = soql;
  let previous = "";
  while (previous !== text) {
    previous = text;
    text = text.replace(/\([^()]*\)/g, " ");
  }
  return text;
}

/** `SELECT COUNT() FROM …`: Salesforce returns no rows, only totalSize. */
export function isCountOnlyQuery(soql: string): boolean {
  return /^\s*select\s+count\s*\(\s*\)\s+from\b/i.test(soql);
}

/**
 * Aggregate queries (COUNT(), SUM(…), GROUP BY…). A LIMIT would change their answer: `SELECT COUNT() … LIMIT 200`
 * returns at most 200 (checked against a real org), so none is added to them.
 */
function isAggregateQuery(soql: string, outer: string): boolean {
  return /\b(count|count_distinct|sum|avg|min|max)\s*\(/i.test(soql) || /\bgroup\s+by\b/i.test(outer);
}

/**
 * Check a query is a single read-only SELECT and add `LIMIT 200` when the outer query has no LIMIT and isn't an
 * aggregate. Throws with a message for the model otherwise.
 */
export function prepareReadOnlyQuery(soql: string): string {
  const query = soql.trim().replace(/;+\s*$/, "");
  if (!/^select\s/i.test(query)) throw new Error("Only SELECT queries are allowed.");
  // Check the query with its quoted text blanked out, so a value like INCLUDES ('A;B') or 'limit 5' isn't
  // mistaken for query syntax.
  const bare = blankStringLiterals(query);
  if (bare.includes(";")) throw new Error("Send one query at a time, without semicolons.");
  const outer = outerQuery(bare);
  if (/\bfor\s+(update|view|reference)\b/i.test(outer)) {
    throw new Error("FOR UPDATE, FOR VIEW and FOR REFERENCE aren't allowed: queries here only read.");
  }
  if (/\blimit\s+\d+/i.test(outer) || /\boffset\s+\d+/i.test(outer) || isAggregateQuery(bare, outer)) return query;
  return `${query} LIMIT ${MAX_ROWS}`;
}

/** Replace the contents of every quoted string (with \' escapes) by nothing, keeping the quotes. */
export function blankStringLiterals(soql: string): string {
  return soql.replace(/'(?:\\.|[^'\\])*'/g, "''");
}

// ---------- Describe cache ----------

const describeCache = new Cache({ namespace: "ai-describe" });
const DESCRIBE_TTL_MS = 24 * 60 * 60 * 1000;

/** Cached JSON per key for 24 hours, in Raycast's Cache (not LocalStorage: describes are large). */
export async function cachedJson<T>(key: string, load: () => Promise<T>): Promise<T> {
  const raw = describeCache.get(key);
  if (raw) {
    try {
      const entry = JSON.parse(raw) as { fetchedAt: number; value: T };
      if (Date.now() - entry.fetchedAt < DESCRIBE_TTL_MS) return entry.value;
    } catch {
      // Ignore a broken entry.
    }
  }
  const value = await load();
  describeCache.set(key, JSON.stringify({ fetchedAt: Date.now(), value }));
  return value;
}

export interface ObjectSummary {
  name: string;
  label: string;
  labelPlural: string;
  keyPrefix: string | null;
  custom: boolean;
  queryable: boolean;
}

/** Every object in the org (global describe), cached per username for 24 hours. */
export async function getObjectList(org: WidgetOrg, conn: Connection): Promise<ObjectSummary[]> {
  return cachedJson(`global:${org.org.username}`, async () => {
    const result = await conn.describeGlobal();
    return result.sobjects.map((s) => ({
      name: s.name,
      label: s.label,
      labelPlural: s.labelPlural,
      keyPrefix: s.keyPrefix ?? null,
      custom: s.custom,
      queryable: s.queryable,
    }));
  });
}

export interface FieldSummary {
  name: string;
  label: string;
  type: string;
  length?: number;
  required?: boolean;
  custom?: boolean;
  referenceTo?: string[];
  relationshipName?: string;
  picklistValues?: string[];
  formula?: boolean;
  helpText?: string;
  /** False when the field can't be set on create or update; left out when it can. */
  createable?: false;
  updateable?: false;
}

export interface ObjectDescription {
  name: string;
  label: string;
  keyPrefix: string | null;
  fields: FieldSummary[];
  childRelationships: { relationshipName: string; childObject: string; field: string }[];
}

/** One object's fields and child relationships, trimmed to what helps write SOQL. Cached 24 hours. */
export async function describeObject(org: WidgetOrg, conn: Connection, objectName: string): Promise<ObjectDescription> {
  // describe3: picklists keep every active value (describe2 kept only the first 50).
  return cachedJson(`describe3:${org.org.username}:${objectName.toLowerCase()}`, async () => {
    const d = await conn.describe(objectName);
    return {
      name: d.name,
      label: d.label,
      keyPrefix: d.keyPrefix ?? null,
      fields: d.fields.map((f) => {
        const field: FieldSummary = { name: f.name, label: f.label, type: f.type };
        if (f.type === "string" || f.type === "textarea") field.length = f.length;
        if (!f.nillable && f.createable && !f.defaultedOnCreate) field.required = true;
        if (f.custom) field.custom = true;
        if (f.referenceTo && f.referenceTo.length > 0) field.referenceTo = f.referenceTo as string[];
        if (f.relationshipName) field.relationshipName = f.relationshipName;
        if (f.calculated) field.formula = true;
        if (f.inlineHelpText) field.helpText = f.inlineHelpText;
        if (!f.createable) field.createable = false;
        if (!f.updateable) field.updateable = false;
        const active = (f.picklistValues ?? []).filter((p) => p.active).map((p) => p.value);
        if (active.length > 0) field.picklistValues = active;
        return field;
      }),
      childRelationships: (d.childRelationships ?? [])
        .filter((c) => c.relationshipName)
        .map((c) => ({ relationshipName: c.relationshipName as string, childObject: c.childSObject, field: c.field })),
    };
  });
}

// ---------- Writes (Phase 2) ----------

/** A field and the value to set, as the model sends it. Values are text and converted by the field's type. */
export interface FieldValue {
  /** Field API name, from describe-object. */
  name: string;
  /** The new value as text: "true"/"false", numbers like 50000, dates as YYYY-MM-DD. Empty clears the field. */
  value: string;
}

export interface WriteTarget {
  org: WidgetOrg;
  conn: Connection;
  orgType: string;
  /** True for Production, and for orgs whose type couldn't be read (treated as production to be safe). */
  isProduction: boolean;
  /** Set when changes to this org are turned off; the tool must refuse. */
  blockedReason?: string;
}

/** Resolve an org for a write, and say whether writes to it are allowed (production is off by default). */
export async function resolveWriteTarget(orgInput: string | undefined): Promise<WriteTarget> {
  try {
    const org = await resolveWidgetOrg(orgInput);
    const conn = await getConnection(org.target);
    const orgType = await getOrgType(org.target, org.org.username);
    const isProduction = orgType === "Production" || orgType === "Unknown";
    const { allowAiProductionChanges } = getPreferenceValues<Preferences>();
    const blockedReason =
      isProduction && !allowAiProductionChanges
        ? `"${org.label}" is ${orgType === "Unknown" ? "an org whose type couldn't be checked, so it's treated as production" : "a production org"}, and AI changes to production orgs are turned off. Make the change in Salesforce, or turn on "Allow AI to Change Production Orgs" in QuickForce's extension settings.`
        : undefined;
    return { org, conn, orgType, isProduction, blockedReason };
  } catch (error) {
    throw new Error(toolErrorMessage(error, orgInput));
  }
}

/** "Acme Dev (Developer Edition)", or "⚠️ PRODUCTION: Acme Prod" so the confirmation can't be misread. */
export function orgConfirmationValue(target: WriteTarget): string {
  return target.isProduction
    ? `⚠️ PRODUCTION: ${target.org.label}${target.orgType === "Unknown" ? " (type unknown)" : ""}`
    : `${target.org.label} (${target.orgType})`;
}

const NUMBER_TYPES = new Set(["int", "double", "currency", "percent", "long"]);

/**
 * Check each field exists and can be set, and convert its text value to the field's type.
 * Throws a message naming the bad field, so the model can fix it.
 */
export function convertFieldValues(
  description: ObjectDescription,
  values: FieldValue[],
  mode: "create" | "update",
): { name: string; label: string; value: string | number | boolean | null }[] {
  if (values.length === 0) throw new Error("No fields given.");
  const seen = new Set<string>();
  return values.map(({ name, value }) => {
    const field = description.fields.find((f) => f.name.toLowerCase() === name.trim().toLowerCase());
    if (!field) {
      throw new Error(`${description.name} has no field "${name}". Call describe-object for the exact API names.`);
    }
    if (seen.has(field.name)) throw new Error(`The field ${field.name} is given twice.`);
    seen.add(field.name);
    if ((mode === "create" && field.createable === false) || (mode === "update" && field.updateable === false)) {
      throw new Error(`${field.name} can't be set on ${mode}.`);
    }
    const text = String(value ?? "").trim();
    if (text === "") {
      if (mode === "create") throw new Error(`No value given for ${field.name}.`);
      return { name: field.name, label: field.label, value: null };
    }
    if (field.type === "boolean") {
      if (!/^(true|false)$/i.test(text)) throw new Error(`${field.name} needs true or false.`);
      return { name: field.name, label: field.label, value: text.toLowerCase() === "true" };
    }
    if (NUMBER_TYPES.has(field.type)) {
      const number = Number(text.replace(/[,\s]/g, ""));
      if (!Number.isFinite(number)) throw new Error(`${field.name} needs a number, not "${text}".`);
      return { name: field.name, label: field.label, value: number };
    }
    if (field.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      throw new Error(`${field.name} needs a date as YYYY-MM-DD.`);
    }
    if (field.type === "reference" && !isSalesforceId(text)) {
      throw new Error(`${field.name} needs a record ID (look it up with run-soql or search-records).`);
    }
    if ((field.type === "picklist" || field.type === "multipicklist") && field.picklistValues) {
      const parts = field.type === "multipicklist" ? text.split(";").map((p) => p.trim()) : [text];
      const values = field.picklistValues;
      const fixed = parts.map((part) => {
        const match = values.find((v) => v.toLowerCase() === part.toLowerCase());
        // Only listed values, even when Salesforce would accept others (most standard picklists aren't
        // restricted), so a typo by the AI doesn't save a junk value.
        if (match) return match;
        const shown =
          values.length > 50 ? `${values.slice(0, 50).join(", ")}, … (${values.length} in all)` : values.join(", ");
        throw new Error(`"${part}" isn't a value of ${field.name}. Values: ${shown}.`);
      });
      return { name: field.name, label: field.label, value: fixed.join(";") };
    }
    return { name: field.name, label: field.label, value: text };
  });
}

// Objects the AI must never create or change: users, permissions, sharing, licences and org setup. Raycast can run
// write tools without showing our confirmation, so this check is what stops a permission or sharing change.
const PROTECTED_OBJECTS = new Set(
  [
    "Organization",
    "Profile",
    "Group",
    "GroupMember",
    "QueueSobject",
    "Territory2",
    "ConnectedApplication",
    "NamedCredential",
    "ExternalCredential",
    "ExternalDataSource",
    "RemoteProxy",
    "CspTrustedSite",
    "CorsWhitelistEntry",
    "Domain",
    "Network",
    "NetworkMember",
    "Site",
  ].map((n) => n.toLowerCase()),
);
const PROTECTED_PATTERNS = [
  /^User/i,
  /Permission/i,
  /License/i,
  /Share$/i,
  /^Setup/i,
  /^Auth/i,
  /^Login/i,
  /^Session/i,
];

/** Throw when the AI tools may not create or change records of this object. Custom objects (`__c`) are allowed. */
export function assertWritableObject(objectName: string): void {
  if (/__c$/i.test(objectName)) return;
  if (PROTECTED_OBJECTS.has(objectName.toLowerCase()) || PROTECTED_PATTERNS.some((p) => p.test(objectName))) {
    throw new Error(
      `QuickForce AI can't create or change ${objectName} records: users, permissions, sharing and setup are off limits. Do this in Salesforce Setup.`,
    );
  }
}

/** Show a value in a confirmation: "(empty)" for null, and long text cut. */
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "(empty)";
  const text = String(value);
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

/** The object a record ID belongs to, from its 3-character prefix. */
export async function objectForId(org: WidgetOrg, conn: Connection, id: string): Promise<ObjectSummary> {
  const object = (await getObjectList(org, conn)).find((o) => o.keyPrefix === id.slice(0, 3));
  if (!object) throw new Error(`No object in this org uses the ID prefix ${id.slice(0, 3)}.`);
  return object;
}

/** First record ID in text (a bare ID or a Lightning URL), or undefined. */
export function extractRecordId(text: string): string | undefined {
  return text.match(/\b[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?\b/g)?.find((m) => isSalesforceId(m) && /\d/.test(m));
}

/**
 * Exactly one user from an ID, username, email or name. Throws when none or several match, listing the
 * candidates, so the model asks which one instead of guessing.
 */
export async function resolveOneUser(target: string, query: string): Promise<SalesforceUser> {
  const wanted = query.trim();
  const isUserId = isSalesforceId(wanted) && wanted.startsWith("005");
  const matches = (await searchUsers(isUserId ? "" : wanted, target)).filter((u) =>
    isUserId ? u.Id.slice(0, 15) === wanted.slice(0, 15) : true,
  );
  if (isUserId && matches.length === 0) {
    // Not in the default browse list: look the ID up directly.
    const conn = await getConnection(target);
    const result = await conn.query<SalesforceUser>(
      `SELECT Id, Name, Username, Email, IsActive, UserType FROM User WHERE Id = '${wanted}' LIMIT 1`,
    );
    if (result.records[0]) return result.records[0];
  }
  if (matches.length === 0) throw new Error(`No user matches "${wanted}".`);
  const lower = wanted.toLowerCase();
  const exact = matches.filter((u) => [u.Username, u.Email, u.Name].some((v) => v?.toLowerCase() === lower));
  const pick = exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : undefined;
  if (!pick) {
    const list = matches
      .slice(0, 8)
      .map((u) => `${u.Name} (${u.Username}, ${u.Id})`)
      .join("; ");
    throw new Error(`Several users match "${wanted}": ${list}. Ask which one, then call again with the ID.`);
  }
  return pick;
}
