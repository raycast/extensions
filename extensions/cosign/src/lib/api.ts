import { callTool } from "./cosign-mcp";
import type {
  Conversation,
  FundingPage,
  JobsPage,
  NetworkRequestPage,
  OrganizationDetail,
  PersonDetail,
  ThreadPage,
} from "./types";

/**
 * Raycast shows what the last run cached before it refreshes, even across an extension update. Its cache key covers a
 * loader's own source and arguments, not the functions it calls. Pass this to loaders that only wrap others, and change
 * it when Cosign's ids or shapes change, so a new version never renders or acts on old data.
 */
export const DATA_VERSION = "2026-12";

/** One reference: a personIdentityId, or a Cosign profile URL or path. Sending both, or a null, is an error. */
export type PersonReference = { personIdentityId: string } | { profileUrl: string };

export const fetchPerson = (ref: PersonReference) => callTool<PersonDetail>("read_person_profile", { ...ref });

/** read_company answers an investment firm with `{ error }`; a firm's profile lives under research_investors. */
export async function fetchOrganization(organizationIdentityId: string): Promise<OrganizationDetail> {
  const company = await callTool<OrganizationDetail | { error: string }>("read_company", {
    request: { action: "profile", args: { organizationIdentityId } },
  });
  if (!("error" in company)) return company;
  const firm = await callTool<OrganizationDetail | { error: string }>("research_investors", {
    request: { action: "firm_profile", args: { organizationIdentityId } },
  });
  if ("error" in firm) throw new Error(firm.error || company.error);
  return firm;
}

/**
 * Follows the funding cursor until Cosign returns null, so older rounds aren't dropped. A non-null `nextCursor` on the
 * result means the history is incomplete: the page cap was hit, or the server repeated a cursor.
 */
export async function fetchFunding(organizationIdentityId: string): Promise<FundingPage> {
  const rounds: FundingPage["rounds"] = [];
  const seen = new Set<string>();
  let coverage = "";
  let cursor: string | null = null;
  for (let i = 0; i < 50; i++) {
    const page: FundingPage = await callTool<FundingPage>("read_company", {
      request: { action: "funding", args: { organizationIdentityId, cursor } },
    });
    coverage = page.coverage;
    rounds.push(...page.rounds.filter((r) => !rounds.some((p) => p.roundId === r.roundId)));
    if (!page.nextCursor) return { coverage, rounds, nextCursor: null };
    if (seen.has(page.nextCursor)) break;
    seen.add(page.nextCursor);
    cursor = page.nextCursor;
  }
  return { coverage, rounds, nextCursor: cursor };
}

// search_jobs takes every criterion explicitly; null, false or [] means "no filter".
const NO_JOB_CRITERIA = {
  savedOnly: false,
  remoteOnly: false,
  city: null,
  minStage: null,
  minRaisedUsd: null,
  minSalaryUsd: null,
  postedDateRange: null,
  investorName: null,
  employerName: null,
  excludedDescriptionTerms: [],
  titleTerm: null,
  descriptionTerm: null,
  country: null,
  onePerCompany: false,
  companyKeywords: [],
};

/** A company's roles are a search filtered by employer name. A next page keeps the query and sends criteria null. */
export const fetchJobs = (employerName: string, cursor: string | null = null) =>
  callTool<JobsPage>("search_jobs", {
    query: `Open roles at ${employerName}`,
    criteria: cursor ? null : { ...NO_JOB_CRITERIA, employerName },
    cursor,
    limit: 10,
  });

/** The 100 most recent conversations; Cosign has no cursor for older ones. */
export const fetchConversations = async () =>
  (await callTool<{ items: Conversation[] }>("read_conversations", { request: { action: "inbox", args: {} } })).items;

export const fetchThread = (threadId: string) =>
  callTool<ThreadPage>("read_conversations", { request: { action: "messages", args: { threadId } } });

/** Follows `continueCursor` up to a few pages (10 requests each). `isDone: false` means the list is still partial. */
export async function fetchNetworkRequests(): Promise<NetworkRequestPage> {
  const page: NetworkRequestPage["page"] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let i = 0; i < 5; i++) {
    const res: NetworkRequestPage = await callTool<NetworkRequestPage>("browse_network", {
      status: "pending",
      limit: 10,
      cursor,
    });
    page.push(...res.page.filter((r) => !page.some((p) => p.id === r.id)));
    cursor = res.continueCursor ?? null;
    if (res.isDone || !cursor || seen.has(cursor)) return { page, isDone: res.isDone, continueCursor: cursor };
    seen.add(cursor);
  }
  return { page, isDone: false, continueCursor: cursor };
}

/**
 * Returns the new chat. Accepting a private introduction reveals who you are, and Cosign refuses it without
 * `confirmIdentityDisclosure`, so pass true only after the person agreed to exactly that.
 */
export const acceptNetworkRequest = (requestId: string, confirmIdentityDisclosure: boolean) =>
  callTool<{ threadId: string; url: string }>("accept_network_request", {
    requestId,
    ...(confirmIdentityDisclosure ? { confirmIdentityDisclosure } : {}),
  });

export const archiveNetworkRequest = (requestId: string) =>
  callTool<null>("set_network_request_archived", { requestId, archived: true });
