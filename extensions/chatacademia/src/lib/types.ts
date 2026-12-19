export const PAPER_PROVIDERS = [
  "pubmed",
  "openalex",
  "crossref",
  "arxiv",
  "semantic-scholar",
  "europe-pmc",
  "eric",
  "google-scholar",
] as const;
export type PaperProvider = (typeof PAPER_PROVIDERS)[number];

export const GRANT_PROVIDERS = ["grants-gov", "nih-reporter", "cordis", "ukri"] as const;
export type GrantProvider = (typeof GRANT_PROVIDERS)[number];

export type Paper = {
  id: string;
  title: string;
  authors: string[];
  doi: string | null;
  year: number | null;
  abstract: string | null;
  url: string;
  provider: PaperProvider;
  pdfUrl: string | null;
  evidenceAvailability: "abstract" | "metadata";
};

export type PaperSearchResult = {
  papers: Paper[];
  retrievedAt: string;
  limitations: string[];
  creditsCharged: number;
};

export type Grant = {
  id: string;
  title: string | null;
  url: string;
  agency: string | null;
  description: string | null;
  closeDate: string | null;
  provider: string;
  kind: "opportunity" | "funded-project";
};

export type GrantSearchResult = {
  grants: Grant[];
  retrievedAt: string;
  limitations: string[];
  creditsCharged: number;
};

export type CitationStatus = "matched" | "possible-match" | "not-found";

export type CitationCheck = {
  title: string;
  status: CitationStatus;
  matchedSource: string;
  papers: Paper[];
};

export type CitationCheckResult = {
  citations: CitationCheck[];
  limitations: string[];
  creditsCharged: number;
};

export type UserInfo = { id: string; name: string; email: string; emailVerified: boolean };
export type CurrentPlan = {
  plan: { key: string; annual: boolean; monthlyCredits: number } | null;
  active: boolean;
  trialing: boolean;
  lifetime: boolean;
};
export type CreditBalance = {
  allocatedCredits: number;
  usedCredits: number;
  availableCredits: number;
  includesPendingReservations: boolean;
};

export type UsageSummary = {
  from: string;
  to: string;
  totalCalls: number;
  succeeded: number;
  failed: number;
  pending: number;
  cancelled: number;
  chargedCredits: number;
  tools: Array<{ tool: string; totalCalls: number; succeeded: number; failed: number; chargedCredits: number }>;
};

export type ToolCallRecord = {
  tool: string;
  status: "pending" | "succeeded" | "failed" | "cancelled";
  createdAt: string;
  completedAt: string | null;
  durationMs: number | null;
  credits: number;
};

export type ToolCallList = {
  calls: ToolCallRecord[];
  page: number;
  pageSize: number;
  totalCalls: number;
};

export type Memory = {
  profile: string;
  activeResearch: string;
  learnFromChats: boolean;
};

export type WorkflowArgument = {
  name: string;
  required: boolean;
  schema: { type?: string; description?: string; maxLength?: number; minimum?: number; maximum?: number };
};

export type ResearchWorkflow = {
  name: string;
  title: string;
  description: string;
  arguments: WorkflowArgument[];
};

export type WorkflowGuidance = {
  description: string;
  messages: Array<{ role: string; content: { type: string; text?: string } | string }>;
};

export type ToolCreditCost = {
  name: string;
  description: string;
  baseCreditsPerUnit: number;
  unit: string;
  additionalModelCredits: boolean;
};
