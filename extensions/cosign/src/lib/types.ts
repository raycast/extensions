/** `lookup_person` item. `handle` is the Cosign handle with its "@"; it isn't an X handle. */
export interface PersonResult {
  name: string;
  personIdentityId: string | null;
  imageUrl: string | null;
  handle: string | null;
  onCosign: boolean;
  profileUrl: string | null;
}

export interface PersonRef {
  personIdentityId: string;
  name: string;
  quote: string | null;
}

/** `read_person_profile` data. `handle` is the Cosign handle, without an "@"; it isn't an X handle. */
export interface PersonDetail {
  handle: string | null;
  personIdentityId: string;
  name: string | null;
  displayName?: string | null;
  profileUrl: string | null;
  imageUrl?: string;
  headline?: string | null;
  bio?: string | null;
  websiteUrl?: string | null;
  linkedinUrl?: string | null;
  city?: string | null;
  featured?: { title: string; description?: string; kind: string; sourceUrl: string; canonicalUrl?: string }[];
  experiences?: {
    organizationIdentityId?: string | null;
    organizationName: string;
    position: string | null;
    title: string;
    startDate: string | null;
    endDate: string | null;
    location: string | null;
    description: string | null;
  }[];
  education?: { school: string; degree: string | null; graduationYear: number | null }[];
  cosignedByCount: number;
  cosignedBy: PersonRef[];
  cosignedCount: number;
  cosigned: PersonRef[];
}

export interface OrganizationResult {
  organizationIdentityId: string | null;
  name: string;
  imageUrl: string | null;
  type: "company" | "investment_firm";
  verified: boolean;
  url: string;
}

export interface TopicCompanyResult {
  organizationIdentityId: string;
  name: string;
  imageUrl: string | null;
  url: string;
  descriptionExcerpt: string | null;
}

/** One entry of a company page section. `href` is a Cosign path for people and investors. */
export interface SectionItem {
  key: string;
  name: string;
  detail?: string;
  href?: string;
}

/** `read_company` and `research_investors` profile. Facts, people and investors arrive as titled page sections. */
export interface OrganizationDetail {
  organizationIdentityId: string;
  name: string;
  tagline: string | null;
  about: string | null;
  websiteUrl: string | null;
  url: string;
  sections: { title: string; items: SectionItem[] }[];
}

export interface FundingRound {
  roundId: string;
  stage: string;
  stageLabel: string | null;
  eventStatus: string;
  announcedAt: number | null;
  amount: { amount: number; currency: string } | null;
  valuation: { amount: number; basis: string; currency: string } | null;
  sourceUrls: string[];
  firms: { organizationIdentityId: string | null; name: string; lead: boolean; url: string | null }[];
  /** A participant is a person (personIdentityId), a firm (investorOrganizationIdentityId), or neither. */
  participants: {
    name: string;
    role: string;
    personIdentityId: string | null;
    investorOrganizationIdentityId: string | null;
    url: string | null;
  }[];
}

export interface FundingPage {
  coverage: string;
  rounds: FundingRound[];
  nextCursor: string | null;
}

export interface Job {
  postingId: string;
  title: string;
  location: string | null;
  remote: boolean | null;
  compensation: string | null;
  roleType: string | null;
  url: string;
  applyUrl: string;
  postedAt: string | null;
  team?: string | null;
  /** Only the first five results of a search carry a description. */
  description?: string | null;
  descriptionTruncated?: boolean;
}

export interface JobsPage {
  totalMatches: number | null;
  jobs: Job[];
  nextCursor: string | null;
}

export interface InboxParty {
  name: string;
  imageUrl: string | null;
  profileUrl: string | null;
  /** Null for an organization counterpart; `principalKey` identifies either kind. */
  userId: string | null;
  principalKey: string;
  type: "person" | "organization";
  cosignHandle: string | null;
}

export interface Conversation {
  threadId: string;
  url: string;
  unread: boolean;
  counterpart: InboxParty;
  /** Why Cosign connected the two people. */
  connectionReason: string | null;
  context: string | null;
  /** One entry per direction: what each person said they would do with the other. */
  signalExchange?: { from: { userId: string }; to: { userId: string }; signalKinds: string[] }[];
  lastMessageAt: number;
  lastMessagePreview: string | null;
}

export interface ThreadMessage {
  messageId: string;
  /** Only "user" messages have an author; "system" and "activity" entries are written by Cosign. */
  kind: "user" | "system" | "activity";
  body: string;
  createdAt: number;
  senderUserId: string | null;
  senderPrincipalKey: string | null;
}

export interface ThreadPage {
  conversation: Omit<Conversation, "url">;
  url: string;
  /** Newest first. */
  page: ThreadMessage[];
  isDone: boolean;
}

export interface RequestExperience {
  experienceId: string;
  companyName: string;
  role: string | null;
  startDate?: string;
  /** "Present" or missing for a current role. */
  endDate?: string;
}

/** A pending connection request. Accept and archive both take its `id`. */
export interface NetworkRequest {
  id: string;
  /** Accepting a private introduction reveals the viewer's identity to the other person. */
  category: "connection" | "private_introduction";
  sentAt: number;
  message: string;
  display: {
    kind: "person" | "organization";
    name: string;
    imageUrl: string | null;
    tagline: string | null;
    /** The sender's Cosign path, e.g. "/some_handle". */
    path: string;
    experiences: RequestExperience[];
  };
}

export interface NetworkRequestPage {
  page: NetworkRequest[];
  isDone: boolean;
  continueCursor?: string | null;
}
