import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { escapeSoqlString, getConnection, isSalesforceId } from "./sfdx";
import { withTimeout } from "./utils";

/**
 * Approval requests waiting on the signed-in user, and Approve/Reject for them.
 *
 * Two sources:
 * - Classic approval processes: `ProcessInstanceWorkitem` rows assigned to the user or to a queue
 *   the user is a direct member of. These can be approved or rejected through `POST /process/approvals`.
 * - Flow approvals (Flow Approval Orchestration): `ApprovalWorkItem` rows with Status 'Assigned'. The object
 *   only exists in newer orgs, so INVALID_TYPE is skipped quietly. In v1 these are read-only (open actions only).
 *
 * Reading is read-only. The only write is `decideApproval`, which callers must confirm with the user first.
 */

// Widget runs must finish well under 30 s: connect (<= 8 s), queue lookup (<= 6 s), then the two
// work item queries in parallel (<= 8 s each), so at most ~22 s in the worst case, usually ~1-2 s.
const CONNECT_TIMEOUT_MS = 8000;
const GROUPS_TIMEOUT_MS = 6000;
const QUERY_TIMEOUT_MS = 8000;
/** Keep the IN list well under SOQL's length limits even for users in many queues. */
const MAX_ACTOR_IDS = 200;
/** Key prefix of ProcessInstanceWorkitem IDs. Only these can go to /process/approvals. */
const WORKITEM_PREFIX = "04i";

export type ApprovalSource = "classic" | "flow";
export type ApprovalAction = "Approve" | "Reject";

export interface PendingApproval {
  /** ProcessInstanceWorkitem ID (classic) or ApprovalWorkItem ID (flow). */
  id: string;
  source: ApprovalSource;
  /** The record being approved. */
  recordId?: string;
  recordName: string;
  /** A number that identifies the record, such as a Case's CaseNumber, when its name is something else. */
  recordNumber?: string;
  /** API name of the record's object, e.g. "Opportunity" or "Discount__c". */
  objectType?: string;
  submitterName?: string;
  /** ISO datetime the item was assigned. */
  createdDate: string;
  /** True when the item is assigned to a queue rather than directly to the user. */
  viaQueue: boolean;
}

/** Context the pending-approvals command reads from LaunchProps.launchContext (sent by the widget). */
export interface PendingApprovalsLaunchContext {
  /** Alias or username of the org. */
  org?: string;
  /** Open the comment form for this work item straight away. */
  workitemId?: string;
  action?: ApprovalAction;
}

export interface PendingApprovals {
  /** Oldest first. */
  items: PendingApproval[];
  /** True when more items are waiting than were returned. */
  hasMore: boolean;
}

function connect(target: string) {
  return withTimeout(getConnection(target), CONNECT_TIMEOUT_MS, "Connecting to the org");
}

function errorText(error: unknown): string {
  const code = (error as { errorCode?: string } | undefined)?.errorCode ?? "";
  return `${code} ${error instanceof Error ? error.message : String(error)}`;
}

function isMissingObjectError(error: unknown): boolean {
  return /INVALID_TYPE|INSUFFICIENT_ACCESS|not supported/i.test(errorText(error));
}

// ---------- Query building (pure) ----------

/** IN-list body ('a','b') of validated, de-duplicated Salesforce IDs. Throws if none are valid. */
export function soqlIdList(ids: string[]): string {
  const valid = Array.from(new Set(ids.filter((id) => isSalesforceId(id)))).slice(0, MAX_ACTOR_IDS);
  if (valid.length === 0) throw new Error("No valid user or queue IDs to look up approvals for");
  return valid.map((id) => `'${escapeSoqlString(id)}'`).join(",");
}

/** Queues the user is a direct member of. */
export function buildQueueMembershipQuery(userId: string): string {
  if (!isSalesforceId(userId)) throw new Error("Invalid user ID");
  return (
    "SELECT GroupId FROM GroupMember " +
    `WHERE UserOrGroupId = '${escapeSoqlString(userId)}' AND Group.Type = 'Queue' ` +
    `LIMIT ${MAX_ACTOR_IDS}`
  );
}

export function buildClassicWorkitemsQuery(actorIds: string[], limit: number): string {
  return (
    "SELECT Id, CreatedDate, ActorId, ProcessInstance.TargetObjectId, ProcessInstance.TargetObject.Name, " +
    "ProcessInstance.TargetObject.Type, ProcessInstance.SubmittedBy.Name " +
    "FROM ProcessInstanceWorkitem " +
    `WHERE ActorId IN (${soqlIdList(actorIds)}) ` +
    `ORDER BY CreatedDate ASC LIMIT ${Math.max(1, Math.floor(limit))}`
  );
}

export function buildFlowWorkitemsQuery(actorIds: string[], limit: number): string {
  return (
    "SELECT Id, Name, CreatedDate, AssignedToId, RelatedRecordId, RelatedRecord.Name, RelatedRecordObjectName, " +
    "ApprovalSubmission.SubmittedBy.Name " +
    "FROM ApprovalWorkItem " +
    `WHERE Status = 'Assigned' AND AssignedToId IN (${soqlIdList(actorIds)}) ` +
    `ORDER BY CreatedDate ASC LIMIT ${Math.max(1, Math.floor(limit))}`
  );
}

// ---------- Record mapping (pure) ----------

export interface ClassicWorkitemRecord {
  Id: string;
  CreatedDate: string;
  ActorId?: string | null;
  ProcessInstance?: {
    TargetObjectId?: string | null;
    TargetObject?: { Name?: string | null; Type?: string | null } | null;
    SubmittedBy?: { Name?: string | null } | null;
  } | null;
}

export interface FlowWorkitemRecord {
  Id: string;
  Name?: string | null;
  CreatedDate: string;
  AssignedToId?: string | null;
  RelatedRecordId?: string | null;
  RelatedRecord?: { Name?: string | null } | null;
  RelatedRecordObjectName?: string | null;
  ApprovalSubmission?: { SubmittedBy?: { Name?: string | null } | null } | null;
}

function validObjectType(value?: string | null): string | undefined {
  return value && /^[A-Za-z][A-Za-z0-9_]*$/.test(value) ? value : undefined;
}

function validId(value?: string | null): string | undefined {
  return value && isSalesforceId(value) ? value : undefined;
}

export function mapClassicWorkitem(record: ClassicWorkitemRecord, userId: string): PendingApproval {
  const pi = record.ProcessInstance;
  return {
    id: record.Id,
    source: "classic",
    recordId: validId(pi?.TargetObjectId),
    recordName: pi?.TargetObject?.Name?.trim() || "Untitled record",
    objectType: validObjectType(pi?.TargetObject?.Type),
    submitterName: pi?.SubmittedBy?.Name?.trim() || undefined,
    createdDate: record.CreatedDate,
    viaQueue: !!record.ActorId && record.ActorId !== userId,
  };
}

export function mapFlowWorkitem(record: FlowWorkitemRecord, userId: string): PendingApproval {
  return {
    id: record.Id,
    source: "flow",
    recordId: validId(record.RelatedRecordId),
    recordName: record.RelatedRecord?.Name?.trim() || record.Name?.trim() || "Untitled record",
    objectType: validObjectType(record.RelatedRecordObjectName),
    submitterName: record.ApprovalSubmission?.SubmittedBy?.Name?.trim() || undefined,
    createdDate: record.CreatedDate,
    viaQueue: !!record.AssignedToId && record.AssignedToId !== userId,
  };
}

/** Oldest first; `hasMore` when the combined sources hold more than `limit`. */
export function mergeApprovals(lists: PendingApproval[][], limit: number): PendingApprovals {
  const all = lists.flat().sort((a, b) => Date.parse(a.createdDate) - Date.parse(b.createdDate));
  return { items: all.slice(0, limit), hasMore: all.length > limit };
}

// ---------- Display helpers (pure) ----------

/** "Opportunity", or a custom object's API name made readable: "ns__Big_Deal__c" -> "Big Deal". */
export function objectLabel(objectType?: string): string {
  if (!objectType) return "Record";
  const match = objectType.match(/^(?:[A-Za-z0-9]+__)?(.+?)__(?:c|mdt|e|x|b)$/);
  return (match ? match[1] : objectType).replace(/_/g, " ");
}

/** Lightning page for the approval request itself (details, history, and Salesforce's own buttons). */
export function approvalRequestPath(item: PendingApproval): string | undefined {
  if (!isSalesforceId(item.id)) return undefined;
  const objectName = item.source === "classic" ? "ProcessInstanceWorkitem" : "ApprovalWorkItem";
  return `/lightning/r/${objectName}/${item.id}/view`;
}

export function canDecide(item: PendingApproval): boolean {
  return item.source === "classic" && isSalesforceId(item.id) && item.id.startsWith(WORKITEM_PREFIX);
}

// ---------- Reading ----------

/**
 * Approval requests waiting on the user (directly or through a queue they belong to), oldest first.
 * @param userId the signed-in user's ID (getCurrentUserId)
 */
export async function getPendingApprovals(
  target: string,
  userId: string,
  options: { limit?: number } = {},
): Promise<PendingApprovals> {
  if (!isSalesforceId(userId)) throw new Error("Invalid user ID");
  const limit = Math.max(1, Math.floor(options.limit ?? 50));
  const conn = await connect(target);

  // Two steps because SOQL refuses "ActorId = :me OR ActorId IN (SELECT ...)" (semi-join with OR).
  const groups = await withTimeout(
    conn.query<{ GroupId: string }>(buildQueueMembershipQuery(userId)),
    GROUPS_TIMEOUT_MS,
    "Queue membership query",
  );
  const actorIds = [userId, ...groups.records.map((g) => g.GroupId)];

  const [classic, flow] = await Promise.all([
    withTimeout(
      conn.query<ClassicWorkitemRecord>(buildClassicWorkitemsQuery(actorIds, limit + 1)),
      QUERY_TIMEOUT_MS,
      "Approvals query",
    ).then((r) => r.records.map((rec) => mapClassicWorkitem(rec, userId))),
    withTimeout(
      conn.query<FlowWorkitemRecord>(buildFlowWorkitemsQuery(actorIds, limit + 1)),
      QUERY_TIMEOUT_MS,
      "Flow approvals query",
    )
      .then((r) => r.records.map((rec) => mapFlowWorkitem(rec, userId)))
      .catch((error) => {
        // Orgs without Flow Approval Orchestration (or without access to it) have no ApprovalWorkItem.
        if (isMissingObjectError(error)) return [] as PendingApproval[];
        throw error;
      }),
  ]);

  const merged = mergeApprovals([classic, flow], limit);
  await addCaseSubjects(conn, merged.items);
  return merged;
}

type Connection = Awaited<ReturnType<typeof connect>>;

/**
 * A Case's name in an approval is its CaseNumber ("00001038"), which says little. Use the Subject as the
 * name and keep the number alongside. Best effort: on any failure the case numbers stay.
 */
async function addCaseSubjects(conn: Connection, items: PendingApproval[]): Promise<void> {
  const cases = items.filter((item) => item.objectType === "Case" && item.recordId);
  if (cases.length === 0) return;
  try {
    const ids = cases.map((item) => `'${escapeSoqlString(item.recordId as string)}'`).join(",");
    const result = await withTimeout(
      conn.query<{ Id: string; CaseNumber?: string | null; Subject?: string | null }>(
        `SELECT Id, CaseNumber, Subject FROM Case WHERE Id IN (${ids})`,
      ),
      QUERY_TIMEOUT_MS,
      "Case subjects query",
    );
    const byId = new Map(result.records.map((record) => [record.Id, record]));
    for (const item of cases) {
      const record = byId.get(item.recordId as string);
      if (!record) continue;
      const number = record.CaseNumber?.trim() || item.recordName;
      item.recordNumber = number;
      item.recordName = record.Subject?.trim() || number;
    }
  } catch {
    // Keep the case numbers.
  }
}

// ---------- Writing ----------

interface ApprovalResultError {
  message?: string;
  statusCode?: string;
}

interface ApprovalResult {
  success?: boolean;
  errors?: (ApprovalResultError | string)[] | null;
  instanceStatus?: string;
}

/**
 * Check a `POST /process/approvals` response: an array with one result per request.
 * Throws with Salesforce's messages when any request failed.
 */
export function checkApprovalResults(response: unknown): ApprovalResult[] {
  if (!Array.isArray(response) || response.length === 0) {
    throw new Error("Salesforce returned an unexpected response");
  }
  const results = response as ApprovalResult[];
  const failures = results.filter((r) => !r || r.success !== true);
  if (failures.length > 0) {
    const messages = failures.flatMap((r) =>
      (r?.errors ?? []).map((e) => (typeof e === "string" ? e : [e.statusCode, e.message].filter(Boolean).join(": "))),
    );
    throw new Error(messages.filter(Boolean).join("; ") || "Salesforce didn't accept the request");
  }
  return results;
}

/** Request body for one approve/reject. */
export function buildApprovalRequest(workitemId: string, action: ApprovalAction, comments = "") {
  return { requests: [{ actionType: action, contextId: workitemId, comments }] };
}

/**
 * Approve or reject a classic approval work item. WRITES to Salesforce: confirm with the user first.
 * @param workitemId a ProcessInstanceWorkitem ID (04i…)
 */
export async function decideApproval(
  target: string,
  workitemId: string,
  action: ApprovalAction,
  comments = "",
): Promise<void> {
  if (action !== "Approve" && action !== "Reject") throw new Error("Unknown approval action");
  if (!isSalesforceId(workitemId) || !workitemId.startsWith(WORKITEM_PREFIX)) {
    throw new Error("Only approval process requests can be approved or rejected here");
  }
  const conn = await connect(target);
  // No timeout on the write itself: giving up early could hide a request that went through.
  let response: unknown;
  try {
    response = await conn.requestPost("/process/approvals", buildApprovalRequest(workitemId, action, comments.trim()));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/INVALID_CROSS_REFERENCE_KEY|ENTITY_IS_DELETED|INVALID_ID_FIELD/i.test(errorText(error))) {
      throw new Error("This request is no longer waiting on you. It may already have been approved or rejected.");
    }
    throw new Error(message);
  }
  checkApprovalResults(response);
}

/**
 * Ask the user to confirm, then approve or reject, with progress and result toasts.
 * Never throws for a Salesforce failure: it shows a failure toast and returns false.
 * @returns true when the decision was sent and accepted, false when cancelled or failed.
 */
export async function confirmAndDecide(
  target: string,
  item: PendingApproval,
  action: ApprovalAction,
  comments = "",
): Promise<boolean> {
  const verb = action === "Approve" ? "Approve" : "Reject";
  const trimmed = comments.trim();
  const confirmed = await confirmAlert({
    title: `${verb} ${item.recordName}?`,
    message: [
      [objectLabel(item.objectType), item.submitterName && `submitted by ${item.submitterName}`]
        .filter(Boolean)
        .join(", "),
      trimmed ? `Comment: ${trimmed}` : "No comment will be added.",
    ]
      .filter(Boolean)
      .join("\n\n"),
    primaryAction: {
      title: verb,
      style: action === "Reject" ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
    },
  });
  if (!confirmed) return false;

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: action === "Approve" ? "Approving…" : "Rejecting…",
    message: item.recordName,
  });
  try {
    await decideApproval(target, item.id, action, trimmed);
    toast.style = Toast.Style.Success;
    toast.title = action === "Approve" ? "Approved" : "Rejected";
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = action === "Approve" ? "Couldn't approve" : "Couldn't reject";
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}
