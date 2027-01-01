import { escapeSoqlString, getConnection, isSalesforceId } from "./sfdx";
import { getCurrentUserId } from "./widget-org";
import { withTimeout } from "./utils";

/**
 * My Cases: the signed-in user's open Cases, most urgent first, with each case's next open milestone
 * (best effort: orgs without Entitlements have no CaseMilestone).
 * Loading is read-only (apart from the user ID cache in widget-org.ts). The one write is closeCase,
 * which runs only from a user action after a confirmation.
 */

// Widget runs must finish well under 30 s: connect (<= 8 s), user ID (<= 6 s), cases (<= 8 s), then
// milestones (<= 5 s), so at most about 27 s in the worst case and usually a second or two.
const CONNECT_TIMEOUT_MS = 8000;
const USER_ID_TIMEOUT_MS = 6000;
const QUERY_TIMEOUT_MS = 8000;
const MILESTONE_TIMEOUT_MS = 5000;
export const CASE_LIMIT = 50;
/** A milestone due within this long counts as "due soon". */
export const DUE_SOON_MS = 2 * 60 * 60 * 1000;

export interface CaseMilestoneInfo {
  /** ISO datetime the next open milestone is due. */
  targetDate: string;
  /** True when any open milestone on the case has been violated. */
  isViolated: boolean;
}

export interface MyCase {
  id: string;
  caseNumber: string;
  subject: string;
  status?: string;
  priority?: string;
  isEscalated: boolean;
  /** ISO datetime. */
  createdDate: string;
  milestone?: CaseMilestoneInfo;
}

export interface MyCases {
  /** Most urgent first (see sortCases). */
  cases: MyCase[];
  /** True when the cases query hit its limit, so there may be more than `cases.length`. */
  truncated: boolean;
}

export type CaseUrgency = "breached" | "escalated" | "due-soon" | "normal";

function connect(target: string) {
  return withTimeout(getConnection(target), CONNECT_TIMEOUT_MS, "Connecting to the org");
}

function soqlId(id: string): string {
  if (!isSalesforceId(id)) throw new Error(`Invalid Salesforce ID: ${id}`);
  return `'${escapeSoqlString(id)}'`;
}

// ---------- Query building (pure) ----------

export function buildCasesQuery(userId: string, limit = CASE_LIMIT): string {
  return (
    "SELECT Id, CaseNumber, Subject, Status, Priority, IsEscalated, CreatedDate " +
    "FROM Case " +
    `WHERE OwnerId = ${soqlId(userId)} AND IsClosed = false ` +
    `ORDER BY CreatedDate ASC LIMIT ${Math.max(1, Math.floor(limit))}`
  );
}

/** Open milestones for the given cases, soonest first. Throws if no ID is valid. */
export function buildMilestonesQuery(caseIds: string[]): string {
  const valid = Array.from(new Set(caseIds.filter((id) => isSalesforceId(id))));
  if (valid.length === 0) throw new Error("No valid case IDs");
  return (
    "SELECT CaseId, TargetDate, IsViolated FROM CaseMilestone " +
    `WHERE IsCompleted = false AND CaseId IN (${valid.map(soqlId).join(",")}) ` +
    "ORDER BY TargetDate ASC"
  );
}

export const CLOSED_CASE_STATUS_QUERY =
  "SELECT ApiName, MasterLabel FROM CaseStatus WHERE IsClosed = true ORDER BY SortOrder LIMIT 1";
const CLOSED_CASE_STATUS_QUERY_LABEL_ONLY =
  "SELECT MasterLabel FROM CaseStatus WHERE IsClosed = true ORDER BY SortOrder LIMIT 1";

// ---------- Record mapping (pure) ----------

export interface CaseRecord {
  Id: string;
  CaseNumber?: string | null;
  Subject?: string | null;
  Status?: string | null;
  Priority?: string | null;
  IsEscalated?: boolean | null;
  CreatedDate: string;
}

export interface CaseMilestoneRecord {
  CaseId: string;
  TargetDate?: string | null;
  IsViolated?: boolean | null;
}

export function toCase(r: CaseRecord): MyCase {
  const caseNumber = r.CaseNumber?.trim() || "";
  return {
    id: r.Id,
    caseNumber,
    subject: r.Subject?.trim() || caseNumber || "(No subject)",
    status: r.Status?.trim() || undefined,
    priority: r.Priority?.trim() || undefined,
    isEscalated: r.IsEscalated === true,
    createdDate: r.CreatedDate,
  };
}

/** Next open milestone per case (earliest TargetDate), flagged violated if any of the case's milestones is. */
export function nextMilestones(records: CaseMilestoneRecord[]): Map<string, CaseMilestoneInfo> {
  const byCase = new Map<string, CaseMilestoneInfo>();
  for (const r of records) {
    if (!r.CaseId || !r.TargetDate || Number.isNaN(Date.parse(r.TargetDate))) continue;
    const current = byCase.get(r.CaseId);
    const violated = r.IsViolated === true || current?.isViolated === true;
    if (!current || Date.parse(r.TargetDate) < Date.parse(current.targetDate)) {
      byCase.set(r.CaseId, { targetDate: r.TargetDate, isViolated: violated });
    } else if (violated) {
      current.isViolated = true;
    }
  }
  return byCase;
}

// ---------- Urgency and ordering (pure) ----------

/** Milliseconds until the case's next milestone is due (negative when past), or undefined without one. */
export function milestoneTimeLeft(item: MyCase, now = Date.now()): number | undefined {
  if (!item.milestone) return undefined;
  return Date.parse(item.milestone.targetDate) - now;
}

export function classifyCase(item: MyCase, now = Date.now()): CaseUrgency {
  const left = milestoneTimeLeft(item, now);
  if (item.milestone?.isViolated || (left !== undefined && left <= 0)) return "breached";
  if (item.isEscalated) return "escalated";
  if (left !== undefined && left <= DUE_SOON_MS) return "due-soon";
  return "normal";
}

export function isHighPriority(item: MyCase): boolean {
  return item.priority?.toLowerCase() === "high";
}

function urgencyRank(item: MyCase, now: number): number {
  switch (classifyCase(item, now)) {
    case "breached":
      return 0;
    case "escalated":
    case "due-soon":
      return 1;
    default:
      return isHighPriority(item) ? 2 : 3;
  }
}

/**
 * Milestone breached first, then escalated (or a milestone due within 2 hours), then High priority,
 * then oldest first. Returns a new array.
 */
export function sortCases(cases: MyCase[], now = Date.now()): MyCase[] {
  return [...cases].sort(
    (a, b) =>
      urgencyRank(a, now) - urgencyRank(b, now) ||
      (isHighPriority(a) === isHighPriority(b) ? 0 : isHighPriority(a) ? -1 : 1) ||
      Date.parse(a.createdDate) - Date.parse(b.createdDate),
  );
}

/** Compact time left: "now", "45m", "1h", "3d". */
export function formatTimeLeft(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

// ---------- Reading ----------

/** Load the user's open cases, most urgent first. Throws if connecting or the cases query fails. */
export async function getMyCases(target: string, username: string): Promise<MyCases> {
  const conn = await connect(target);
  const userId = await withTimeout(getCurrentUserId(target, username), USER_ID_TIMEOUT_MS, "Looking up your user");
  const result = await withTimeout(conn.query<CaseRecord>(buildCasesQuery(userId)), QUERY_TIMEOUT_MS, "Cases query");
  const cases = result.records.filter((r) => isSalesforceId(r.Id)).map(toCase);

  // Two steps (cases, then their milestones by ID) rather than a semi-join. Best effort: orgs without
  // Entitlements can't query CaseMilestone, and any failure just leaves the cases without milestones.
  if (cases.length > 0) {
    try {
      const milestones = await withTimeout(
        conn.query<CaseMilestoneRecord>(buildMilestonesQuery(cases.map((c) => c.id))),
        MILESTONE_TIMEOUT_MS,
        "Milestones query",
      );
      const byCase = nextMilestones(milestones.records);
      for (const item of cases) item.milestone = byCase.get(item.id);
    } catch {
      // Carry on without milestones.
    }
  }

  return { cases: sortCases(cases), truncated: result.records.length >= CASE_LIMIT };
}

// ---------- Close Case (the one write) ----------

interface CaseStatusRecord {
  ApiName?: string | null;
  MasterLabel?: string | null;
}

/** The value to set Case.Status to when closing: the first closed status by sort order. Action-only. */
export async function getClosedCaseStatus(target: string): Promise<string> {
  const conn = await connect(target);
  let records: CaseStatusRecord[];
  try {
    records = (
      await withTimeout(conn.query<CaseStatusRecord>(CLOSED_CASE_STATUS_QUERY), QUERY_TIMEOUT_MS, "Case status lookup")
    ).records;
  } catch (error) {
    // ApiName isn't available in older API versions; fall back to the label.
    const code = (error as { errorCode?: string } | undefined)?.errorCode ?? "";
    const text = `${code} ${error instanceof Error ? error.message : String(error)}`;
    if (!/INVALID_FIELD|No such column/i.test(text)) throw error;
    records = (
      await withTimeout(
        conn.query<CaseStatusRecord>(CLOSED_CASE_STATUS_QUERY_LABEL_ONLY),
        QUERY_TIMEOUT_MS,
        "Case status lookup",
      )
    ).records;
  }
  const value = records[0]?.ApiName || records[0]?.MasterLabel;
  if (!value) throw new Error("This org has no closed Case status");
  return value;
}

/** Close a case by setting its Status to the org's closed status. WRITES: confirm with the user first. */
export async function closeCase(target: string, caseId: string): Promise<void> {
  if (!isSalesforceId(caseId)) throw new Error("Invalid case ID");
  const status = await getClosedCaseStatus(target);
  const conn = await connect(target);
  // No timeout on the write itself: giving up early could hide an update that went through.
  const result = await conn.sobject("Case").update({ Id: caseId, Status: status });
  const outcome = Array.isArray(result) ? result[0] : result;
  if (!outcome?.success) {
    const errors = (outcome as { errors?: Array<{ message?: string } | string> } | undefined)?.errors ?? [];
    const message = errors
      .map((e) => (typeof e === "string" ? e : e.message))
      .filter(Boolean)
      .join("; ");
    throw new Error(message || "Salesforce didn't accept the update");
  }
}
