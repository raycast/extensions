import { getPreferenceValues } from "@raycast/api";
import { readableAuthors } from "./citation";
import { callTool } from "./mcp";
import type {
  CitationCheckResult,
  CreditBalance,
  CurrentPlan,
  GrantProvider,
  GrantSearchResult,
  Memory,
  PaperProvider,
  PaperSearchResult,
  ResearchWorkflow,
  ToolCallList,
  ToolCreditCost,
  UsageSummary,
  UserInfo,
  WorkflowGuidance,
} from "./types";

export const SOURCE_PRESETS: Record<string, { title: string; providers: PaperProvider[] }> = {
  balanced: { title: "Balanced (PubMed, OpenAlex, Crossref)", providers: ["pubmed", "openalex", "crossref"] },
  biomedical: { title: "Biomedical (PubMed, Europe PMC)", providers: ["pubmed", "europe-pmc"] },
  computing: { title: "Computing and Physics (arXiv, Semantic Scholar)", providers: ["arxiv", "semantic-scholar"] },
  social: {
    title: "Social Sciences (OpenAlex, Semantic Scholar, Crossref)",
    providers: ["openalex", "semantic-scholar", "crossref"],
  },
  education: { title: "Education (ERIC, OpenAlex)", providers: ["eric", "openalex"] },
  scholar: { title: "Google Scholar", providers: ["google-scholar"] },
  all: {
    title: "All Databases",
    providers: ["pubmed", "openalex", "crossref", "arxiv", "semantic-scholar", "europe-pmc", "eric", "google-scholar"],
  },
};

export function defaultPaperProviders(): PaperProvider[] {
  const { sources } = getPreferenceValues<Preferences>();
  return (SOURCE_PRESETS[sources] ?? SOURCE_PRESETS.balanced).providers;
}

export function defaultResultLimit(): number {
  const { resultLimit } = getPreferenceValues<Preferences>();
  const value = Number(resultLimit);
  return Number.isInteger(value) && value >= 1 && value <= 20 ? value : 10;
}

export function defaultModel(): "fast" | "pro" | "max" {
  const { model } = getPreferenceValues<Preferences>();
  return model === "fast" || model === "max" ? model : "pro";
}

export type PaperSearchInput = {
  query: string;
  providers?: PaperProvider[];
  limit?: number;
  offset?: number;
  yearFrom?: number;
  yearTo?: number;
};

// Author names as people read them ("Doe. Jane" from PubMed becomes "Jane Doe").
function withReadableAuthors(result: PaperSearchResult): PaperSearchResult {
  return {
    ...result,
    papers: result.papers.map((paper) => ({ ...paper, authors: readableAuthors(paper.authors, paper.provider) })),
  };
}

export async function searchPapers(input: PaperSearchInput) {
  const result = await callTool<PaperSearchResult>("search_papers", {
    ...input,
    query: input.query.slice(0, 150),
    providers: input.providers ?? defaultPaperProviders(),
    limit: input.limit ?? defaultResultLimit(),
  });
  return withReadableAuthors(result);
}

export async function getPaperEvidence(id: string) {
  return withReadableAuthors(await callTool<PaperSearchResult>("get_paper_evidence", { id }));
}

export type GrantSearchInput = {
  query: string;
  providers?: GrantProvider[];
  limit?: number;
  offset?: number;
  deadlineFrom?: string;
  deadlineTo?: string;
};

export function searchGrants(input: GrantSearchInput) {
  return callTool<GrantSearchResult>("search_grants", {
    ...input,
    query: input.query.slice(0, 150),
    providers: input.providers ?? ["grants-gov"],
    limit: input.limit ?? defaultResultLimit(),
  });
}

export function verifyCitations(titles: string[]) {
  return callTool<CitationCheckResult>("verify_citations", { titles });
}

export function runAnalysisTool(name: string, args: Record<string, unknown>) {
  return callTool<Record<string, unknown>>(name, { model: defaultModel(), ...args });
}

export const getUserInfo = () => callTool<UserInfo>("get_user_info");
export const getCurrentPlan = () => callTool<CurrentPlan>("get_current_plan");
export const getCreditBalance = (options?: { interactive?: boolean }) =>
  callTool<CreditBalance>("get_credit_balance", {}, options);
export const getToolCreditCosts = () => callTool<{ tools: ToolCreditCost[] }>("get_tool_credit_costs");
export const getMyMemory = () => callTool<Memory>("get_my_memory");
export const rememberAboutMe = (fact: string) => callTool<{ saved: boolean }>("remember_about_me", { fact });
export const getUsageSummary = (from?: string, to?: string) =>
  callTool<UsageSummary>("get_mcp_usage_summary", { from, to });
export const listToolCalls = (input: {
  from?: string;
  to?: string;
  tool?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}) => callTool<ToolCallList>("list_mcp_tool_calls", input);
export const listResearchWorkflows = () => callTool<{ workflows: ResearchWorkflow[] }>("list_research_workflows");
export const getResearchWorkflow = (name: string, args: Record<string, string>) =>
  callTool<WorkflowGuidance>("get_research_workflow", { name, arguments: args });
export const submitFeedback = (type: "bug" | "feature" | "improvement" | "question" | "other", message: string) =>
  callTool<{ submitted: boolean }>("submit_feedback", { type, message });
