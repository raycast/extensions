import { gql } from "@apollo/client";
import * as Apollo from "@apollo/client";
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = { [_ in K]?: never };
export type Incremental<T> = T | { [P in keyof T]?: P extends " $fragmentName" | "__typename" ? T[P] : never };
const defaultOptions = {} as const;
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string };
  String: { input: string; output: string };
  Boolean: { input: boolean; output: boolean };
  Int: { input: number; output: number };
  Float: { input: number; output: number };
  /** An arbitrarily large integer encoded as a decimal string. */
  BigInt: { input: any; output: any };
  /**
   * An RFC 3339-encoded UTC date string, such as 1973-11-29T21:33:09Z. This value can be parsed into a
   * JavaScript Date using Date.parse. To produce this value from a JavaScript Date instance, use
   * Date#toISOString.
   */
  DateTime: { input: any; output: any };
  /** A Git object ID (SHA-1 hash, 40 hexadecimal characters). */
  GitObjectID: { input: any; output: any };
  /** A string that contains valid JSON, with additional support for //-style comments and trailing commas. */
  JSONCString: { input: any; output: any };
  /** A valid JSON value. */
  JSONValue: { input: any; output: any };
  /** A quadruple that represents all possible states of the published value: true, false, 'draft', 'pushed-only', or null. */
  PublishedValue: { input: any; output: any };
};

/** Access request status enum */
export enum AccessRequestStatus {
  /** Access request was approved */
  Approved = "APPROVED",
  /** Access request was canceled */
  Canceled = "CANCELED",
  /** Access request is submitted and waiting for actions */
  Pending = "PENDING",
  /** Access request was rejected */
  Rejected = "REJECTED",
}

/** Input for configuring access restrictions in site configuration. */
export type AccessRestrictionsConfigurationInput = {
  /** Allowed client IP addresses (e.g., load balancer ranges). */
  clientIpAddress: Array<Scalars["String"]["input"]>;
  /** Whether repository permissions are enforced for site admins. */
  enforceForSiteAdmins: Scalars["Boolean"]["input"];
  /** Custom error message shown when access is denied. */
  errorMessageTemplate: Scalars["String"]["input"];
  /** Whether IP allowlist is enabled. */
  ipAllowlistEnabled: Scalars["Boolean"]["input"];
  /** Trusted client IP addresses that bypass user IP checks. */
  trustedClientIpAddress: Array<Scalars["String"]["input"]>;
  /** Allowed user IP addresses (CIDR notation supported). */
  userIpAddress: Array<Scalars["String"]["input"]>;
  /** Request headers to check for user IP address. */
  userIpRequestHeaders: Array<Scalars["String"]["input"]>;
};

/** Policy for access token creation. */
export enum AccessTokensAllowPolicy {
  /** All users can create access tokens. */
  AllUsersCreate = "ALL_USERS_CREATE",
  /** Access tokens are disabled entirely. */
  None = "NONE",
  /** Only site admins can create access tokens (existing tokens still work until revoked). */
  SiteAdminCreate = "SITE_ADMIN_CREATE",
}

/** Access token configuration input. */
export type AccessTokensInput = {
  /** Allow or restrict the use of access tokens. */
  allow: AccessTokensAllowPolicy;
  /** Whether to allow tokens without expiration. */
  allowNoExpiration: Scalars["Boolean"]["input"];
};

/** Input for posting a general comment, without a file or revision anchor. */
export type AddChangeRequestCommentInput = {
  /** The comment as code-host markup. */
  body: Scalars["String"]["input"];
  /** The change request to comment on. */
  changeRequest: Scalars["ID"]["input"];
  /**
   * A key the client generates for the comment, such as a UUID, and sends again
   * when it retries. A retry with the same key returns the comment stored first,
   * even if its body differs, instead of storing it again.
   */
  idempotencyKey?: InputMaybe<Scalars["String"]["input"]>;
};

/** Input for adding a link to a changeset. */
export type AddChangeRequestLinkInput = {
  /** The changeset. */
  changeRequest: Scalars["ID"]["input"];
  /**
   * The text to show for the link, at most 100 characters. Leading and
   * trailing whitespace is removed. Empty shows the URL's host instead.
   */
  label?: InputMaybe<Scalars["String"]["input"]>;
  /** The absolute HTTP(S) URL to link to, at most 2048 characters. */
  url: Scalars["String"]["input"];
};

/** Input for starting a change request review thread. */
export type AddChangeRequestReviewThreadInput = {
  /** The comment as code-host markup. */
  body: Scalars["String"]["input"];
  /** The change request to comment on. */
  changeRequest: Scalars["ID"]["input"];
  /** The last line, inclusive, in the file on endSide. */
  endLine: Scalars["Int"]["input"];
  /** The side containing the last line. */
  endSide: DiffAnchorSide;
  /**
   * The head commit of the diff the lines refer to. The thread is posted on
   * this commit, even if the change request has newer commits by then.
   */
  expectedHeadOID: Scalars["GitObjectID"]["input"];
  /**
   * A key the client generates for the comment, such as a UUID, and sends again
   * when it retries. A retry with the same key returns the comment stored first,
   * even if its body differs, instead of storing it again.
   */
  idempotencyKey?: InputMaybe<Scalars["String"]["input"]>;
  /** The path of the commented file in the diff. */
  path: Scalars["String"]["input"];
  /** The first line, inclusive, in the file on startSide. */
  startLine: Scalars["Int"]["input"];
  /** The side containing the first line. */
  startSide: DiffAnchorSide;
};

/** A note for the generator of a compendium. */
export type AddCompendiumNoteInput = {
  /** The note, in plain text. */
  body: Scalars["String"]["input"];
  /** The compendium. */
  compendium: Scalars["ID"]["input"];
  /**
   * A data URL (image/png, image/jpeg, image/gif or image/webp, at most
   * 4 MB) such as a photo of a hand-drawn diagram; it informs the directions
   * but is never shown to readers.
   */
  image?: InputMaybe<Scalars["String"]["input"]>;
};

/** A new external service. */
export type AddExternalServiceInput = {
  /** The JSON configuration of the external service. */
  config: Scalars["String"]["input"];
  /** The display name of the external service. */
  displayName: Scalars["String"]["input"];
  /** The kind of the external service. */
  kind: ExternalServiceKind;
  /**
   * The namespace this external service belongs to.
   * @deprecated ignored, user and organization code host connections are no longer supported
   */
  namespace?: InputMaybe<Scalars["ID"]["input"]>;
};

/** Input object for adding insight view to dashboard. */
export type AddInsightViewToDashboardInput = {
  /** ID of the dashboard. */
  dashboardId: Scalars["ID"]["input"];
  /** ID of the insight view to attach to the dashboard */
  insightViewId: Scalars["ID"]["input"];
};

/** The intended audience for an alert. */
export enum AlertAudience {
  /** The alert should be shown to all users. */
  Everyone = "EVERYONE",
  /** The alert should only be shown to site administrators. */
  Siteadmin = "SITEADMIN",
}

/** The possible types of alerts (Alert.type values). */
export enum AlertType {
  Error = "ERROR",
  Info = "INFO",
  Warning = "WARNING",
}

/** A Deep Search conversation to bind to a part of a compendium. */
export type AttachCompendiumThreadInput = {
  /** The chapter or diagram node id; omitted for the compendium as a whole. */
  anchorID?: InputMaybe<Scalars["String"]["input"]>;
  /** The part of the compendium the conversation was asked about. */
  anchorKind: CompendiumThreadAnchorKind;
  /** The compendium. */
  compendium: Scalars["ID"]["input"];
  /** The Deep Search conversation's ID. */
  conversationID: Scalars["ID"]["input"];
};

/** How an attached changeset relates to its workspace's current result. */
export enum AttachedChangesetSyncState {
  /** The changeset reflects the workspace's current result. */
  Current = "CURRENT",
  /** The current workspace result must be applied to the changeset. */
  NeedsApply = "NEEDS_APPLY",
  /** The current workspace result no longer contains this changeset. */
  NeedsRemoval = "NEEDS_REMOVAL",
  /** The workspace must run before the changeset can be synchronized. */
  NeedsRun = "NEEDS_RUN",
}

/** Denotes the type of operation of a given log entry. */
export enum AuditLogOperation {
  /** Denotes this log entry represents an INSERT query. */
  Create = "CREATE",
  /** Denotes this log entry represents an UPDATE query. */
  Modify = "MODIFY",
}

/** Input for identifying an auth provider for reordering. */
export type AuthProviderReorderInput = {
  /** The stable configuration identifier of the auth provider. */
  configID: Scalars["String"]["input"];
  /** The service type of the auth provider (e.g., "github", "gitlab", "saml"). */
  serviceType: Scalars["String"]["input"];
};

/** Input for recording an auth provider wizard validation result. */
export type AuthProviderWizardValidationResultInput = {
  /** The authenticated user's display name. */
  displayName?: InputMaybe<Scalars["String"]["input"]>;
  /** The authenticated user's email. */
  email?: InputMaybe<Scalars["String"]["input"]>;
  /** Error message if the validation failed. */
  errorMessage?: InputMaybe<Scalars["String"]["input"]>;
  /** Groups the authenticated user belongs to. */
  groups?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /** The authenticated subject identifier. */
  subject?: InputMaybe<Scalars["String"]["input"]>;
  /** Whether the validation was successful. */
  success: Scalars["Boolean"]["input"];
  /** The authenticated user's username. */
  username?: InputMaybe<Scalars["String"]["input"]>;
  /** Any warnings from the validation. */
  warnings?: InputMaybe<Array<Scalars["String"]["input"]>>;
};

/** The type of authentication wizard. */
export enum AuthWizardType {
  /** Bitbucket Cloud OAuth authentication provider wizard. */
  AuthProviderBitbucketCloud = "AUTH_PROVIDER_BITBUCKET_CLOUD",
  /** Bitbucket Server OAuth authentication provider wizard. */
  AuthProviderBitbucketServer = "AUTH_PROVIDER_BITBUCKET_SERVER",
  /** Gerrit authentication provider wizard. */
  AuthProviderGerrit = "AUTH_PROVIDER_GERRIT",
  /** GitHub OAuth authentication provider wizard. */
  AuthProviderGithub = "AUTH_PROVIDER_GITHUB",
  /** GitLab OAuth authentication provider wizard. */
  AuthProviderGitlab = "AUTH_PROVIDER_GITLAB",
  /**
   * OAuth 2.0 provider wizard. Users connect accounts on these providers, but
   * nobody signs in with them.
   */
  AuthProviderInference = "AUTH_PROVIDER_INFERENCE",
  /** OpenID Connect authentication provider wizard. */
  AuthProviderOpenidconnect = "AUTH_PROVIDER_OPENIDCONNECT",
  /** SAML authentication provider wizard. */
  AuthProviderSaml = "AUTH_PROVIDER_SAML",
  /**
   * Unknown or unrecognized wizard type. Used when a draft has a wizard_type
   * value that no longer matches any known type.
   */
  Unknown = "UNKNOWN",
}

/** BackfillQueueOrderBy enumerates the ways a backfill queue list can be ordered. */
export enum BackfillQueueOrderBy {
  QueuePosition = "QUEUE_POSITION",
  State = "STATE",
}

/** Enum of the possible background routine types */
export enum BackgroundRoutineType {
  /** Custom routine */
  Custom = "CUSTOM",
  /** DB-backed worker */
  DbBacked = "DB_BACKED",
  /** Periodic routine */
  Periodic = "PERIODIC",
  /** Periodic routine with metrics set up */
  PeriodicWithMetrics = "PERIODIC_WITH_METRICS",
}

/** One answer to an ask_user prompt. */
export type BatchChangeAgentAskUserAnswerInput = {
  /**
   * The user's answer. For text questions this is the text answer. For options
   * questions this is the selected option ID, except freeform options use the
   * typed answer. Null, omitted, or blank means the user ignored this question.
   */
  answer?: InputMaybe<Scalars["String"]["input"]>;
  /** The question ID from the ask_user tool call arguments. */
  id: Scalars["String"]["input"];
  /** The key of the selected freeform option. */
  optionKey?: InputMaybe<Scalars["String"]["input"]>;
};

/** The progress of the cleanup a Complete or Archive declaration started. */
export enum BatchChangeAgentCleanupState {
  /**
   * Cleanup stopped retrying. The agent cannot be restored until cleanup
   * settles; declaring the current state again retries it.
   */
  Failed = "FAILED",
  /** Cleanup is canceling and draining work and closing changesets. */
  Pending = "PENDING",
  /** All admitted work drained and every open or draft changeset closed. */
  Settled = "SETTLED",
}

/** How long a collaborator grant lasts. */
export enum BatchChangeAgentCollaboratorExpiry {
  /** The grant does not expire. It lasts until it is revoked. */
  Never = "NEVER",
  OneHour = "ONE_HOUR",
  SevenDays = "SEVEN_DAYS",
  TwentyFourHours = "TWENTY_FOUR_HOURS",
}

/**
 * Input for a conversation reference content block. Identifies another batch
 * change agent conversation the user selected via @@ mention in the prompt
 * editor.
 */
export type BatchChangeAgentConversationReferenceBlockInput = {
  /**
   * Which kind of conversation readToken addresses. The @@ mention list
   * surfaces both batch change agents and Deep Search conversations, and
   * their read tokens live in different stores.
   */
  kind: BatchChangeAgentConversationReferenceKind;
  /**
   * The read token of the referenced conversation, used by the agent to
   * fetch its content.
   */
  readToken: Scalars["String"]["input"];
  /** The title of the referenced conversation, snapshotted at mention time. */
  title: Scalars["String"]["input"];
};

/**
 * The kind of conversation a BatchChangeAgentConversationReferenceBlockInput
 * or BatchChangeAgentConversationReferenceBlock addresses.
 */
export enum BatchChangeAgentConversationReferenceKind {
  /**
   * Another batch change agent, addressed by its read token in the
   * batch_change_agents table.
   */
  AgenticBatchChange = "AGENTIC_BATCH_CHANGE",
  /**
   * A Deep Search conversation, addressed by its read token in the Deep
   * Search conversation store.
   */
  DeepSearchConversation = "DEEP_SEARCH_CONVERSATION",
}

/** Input for a diff comment content block. */
export type BatchChangeAgentDiffCommentBlockInput = {
  /** The base revision of the diff. */
  base: Scalars["String"]["input"];
  /** The user's comment attached to this diff selection. */
  comment: Scalars["String"]["input"];
  /** The end line of the selection on endSide. */
  endLine: Scalars["Int"]["input"];
  /** The side that endLine belongs to. */
  endSide: BatchChangeAgentDiffSide;
  /** The head revision of the diff. */
  head: Scalars["String"]["input"];
  /** The new path of the file, or null if the file was deleted. */
  newPath?: InputMaybe<Scalars["String"]["input"]>;
  /** The old path of the file, or null if the file was added. */
  oldPath?: InputMaybe<Scalars["String"]["input"]>;
  /** The repository that the diff belongs to. */
  repo: Scalars["String"]["input"];
  /** The exact diff text selected by the user. */
  source: Scalars["String"]["input"];
  /** The start line of the selection on startSide. */
  startLine: Scalars["Int"]["input"];
  /** The side that startLine belongs to. */
  startSide: BatchChangeAgentDiffSide;
};

/** The side of the diff that a line number belongs to. */
export enum BatchChangeAgentDiffSide {
  Base = "BASE",
  Head = "HEAD",
}

/**
 * Input for a file content block. The file's bytes are stored in the agent
 * virtual filesystem and read on demand by the agent; they are not echoed back.
 */
export type BatchChangeAgentFileBlockInput = {
  /** Byte size for an existing file reference. Required with path. */
  byteSize?: InputMaybe<Scalars["Int"]["input"]>;
  /** MIME type for an existing file reference. Required with path. */
  mimeType?: InputMaybe<Scalars["String"]["input"]>;
  /** The original file name (for example, data.csv). */
  name: Scalars["String"]["input"];
  /**
   * Existing file path in the agent virtual filesystem. Set this instead of
   * url when resubmitting a previously uploaded file reference, such as on
   * retry.
   */
  path?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * File data URL (for example, data:text/csv;base64,...). Set this for a new
   * upload. The MIME type is detected and validated server-side; only text files
   * are accepted.
   */
  url?: InputMaybe<Scalars["String"]["input"]>;
};

/** A grant that shares an agent with a user who does not own it. */
export enum BatchChangeAgentGrantRelation {
  /** May read and drive the agent. Given on invite. */
  Collaborator = "COLLABORATOR",
  /** May read the agent. Given to the previous owner on handover. */
  Viewer = "VIEWER",
}

/** Input for an image content block. */
export type BatchChangeAgentImageBlockInput = {
  /** Image data URL (for example, data:image/png;base64,...). */
  url: Scalars["String"]["input"];
};

/**
 * A batch change agent inbox fact kind: the type of event that can be recorded
 * in a thread's inbox and wake the agent.
 */
export enum BatchChangeAgentInboxFactKind {
  /** Every changeset merge that the agent queued in a batch change has finished. */
  AgentChangesetMergesFinished = "AGENT_CHANGESET_MERGES_FINISHED",
  /**
   * Every changeset publication or update that the agent started in a batch
   * change has finished.
   */
  AgentChangesetPublicationsFinished = "AGENT_CHANGESET_PUBLICATIONS_FINISHED",
  /** Checks of the agent's last publish have settled or remain unresolved after the timeout. */
  AgentPublicationChecks = "AGENT_PUBLICATION_CHECKS",
  /**
   * Every BCA-owned batch spec workspace execution job that the agent started in
   * a run has finished: completed, failed, or canceled.
   */
  AgentWorkspacesFinished = "AGENT_WORKSPACES_FINISHED",
  /**
   * A BCA-owned batch spec workspace execution job that the agent started completed.
   * Nothing records this kind; it remains only for wakes stored by older
   * versions. Agent-started runs wake with AGENT_WORKSPACES_FINISHED.
   */
  AgentWorkspaceExecutionCompleted = "AGENT_WORKSPACE_EXECUTION_COMPLETED",
  /**
   * A BCA-owned changeset's check state transitioned into failed.
   * The product calls these "checks" to stay agnostic to the system producing
   * them; "CI" remains in this enum value only for backward compatibility.
   */
  ChangesetCiFailed = "CHANGESET_CI_FAILED",
  /**
   * A BCA-owned changeset's check state transitioned into passed. Nothing records
   * this kind; it remains only for wakes stored by older versions.
   */
  ChangesetCiPassed = "CHANGESET_CI_PASSED",
  /** A changeset publication job started by the user or agent, or its reconcile, failed. */
  ChangesetPublicationFailed = "CHANGESET_PUBLICATION_FAILED",
  /** A BCA-owned changeset hook did not run because its attempt budget was exhausted. */
  WorkspaceChangesetHookAttemptsExhausted = "WORKSPACE_CHANGESET_HOOK_ATTEMPTS_EXHAUSTED",
  /** A BCA-owned changeset hook execution job failed. */
  WorkspaceChangesetHookFailed = "WORKSPACE_CHANGESET_HOOK_FAILED",
  /** A BCA-owned changeset hook execution job succeeded. */
  WorkspaceChangesetHookSucceeded = "WORKSPACE_CHANGESET_HOOK_SUCCEEDED",
  /** A BCA-owned batch spec workspace execution job failed. */
  WorkspaceExecutionFailed = "WORKSPACE_EXECUTION_FAILED",
}

/**
 * The lifecycle of a batch change agent. Only a person changes it: an idle agent
 * or merged pull requests do not complete it.
 */
export enum BatchChangeAgentLifecycleState {
  /** Like COMPLETED, and hidden from the default agent list. */
  Archived = "ARCHIVED",
  /** A person declared the agent's work done. It accepts no new work. */
  Completed = "COMPLETED",
  /** The agent accepts work. */
  InProgress = "IN_PROGRESS",
}

/**
 * One structured content block in an input message. Any combination of text,
 * image, file, diffComment, workspaceReference, and conversationReference may be
 * set.
 */
export type BatchChangeAgentMessageContentBlockInput = {
  /**
   * A reference to another batch change agent or Deep Search conversation,
   * inserted via @@ mention in the prompt editor. May be provided on its own
   * or together with other block kinds.
   */
  conversationReference?: InputMaybe<BatchChangeAgentConversationReferenceBlockInput>;
  /**
   * A diff comment block. May be provided on its own or together with other
   * block kinds.
   */
  diffComment?: InputMaybe<BatchChangeAgentDiffCommentBlockInput>;
  /**
   * A file block for an uploaded text file (CSV, Markdown, plain text, etc.).
   * May be provided on its own or together with other block kinds.
   */
  file?: InputMaybe<BatchChangeAgentFileBlockInput>;
  /**
   * An image block. May be provided on its own or together with other block
   * kinds.
   */
  image?: InputMaybe<BatchChangeAgentImageBlockInput>;
  /**
   * A text block. May be provided on its own or together with other block
   * kinds.
   */
  text?: InputMaybe<BatchChangeAgentTextBlockInput>;
  /**
   * A workspace reference block pointing at a workspace the user selected in
   * the workspace explorer. Send one block per referenced workspace. May be
   * provided on its own or together with other block kinds.
   */
  workspaceReference?: InputMaybe<BatchChangeAgentWorkspaceReferenceBlockInput>;
};

/** Input for a single user message submitted to a batch change agent thread. */
export type BatchChangeAgentMessageInput = {
  /**
   * The ordered structured content blocks composing this user message
   * (for example, text blocks and image blocks).
   */
  content: Array<BatchChangeAgentMessageContentBlockInput>;
};

/** A new name for an agent's batch change in a handover. */
export type BatchChangeAgentNewBatchChangeNameInput = {
  /** The ID of the agent. */
  id: Scalars["ID"]["input"];
  /** The new name of the agent's batch change. */
  name: Scalars["String"]["input"];
};

/** The kind of decision a batch change agent is paused on. */
export enum BatchChangeAgentPendingDecisionKind {
  /**
   * The agent raised a human-approval gate for a tool call. Decide with
   * submitBatchChangeAgentToolApproval.
   */
  Approval = "APPROVAL",
  /**
   * The agent asked the user one or more questions via the ask_user tool.
   * Answer with submitBatchChangeAgentAskUserResponse.
   */
  Question = "QUESTION",
}

/** The scope and mode of an ALLOW publication decision. */
export type BatchChangeAgentPublicationApprovalInput = {
  /** The reviewed publication mode, optionally lowered from READY to DRAFT. */
  mode: BatchChangeAgentPublicationMode;
  /** How far the publication approval extends. */
  scope: BatchChangeAgentPublicationApprovalScope;
};

/** How far a publication approval applies. */
export enum BatchChangeAgentPublicationApprovalScope {
  /**
   * Also allow draft publication in these repositories for all current and future
   * attended agents created and continuously owned by this user.
   */
  AllAttendedAgents = "ALL_ATTENDED_AGENTS",
  /** Allow this agent to publish in the reviewed repositories up to the selected mode. */
  ThisAgent = "THIS_AGENT",
}

/** How a direct Publish opens selected workspaces on the code host. */
export enum BatchChangeAgentPublicationMode {
  /**
   * Push branches without opening changesets. The request is refused before
   * anything is pushed when a selected workspace's code host type does not support
   * pushing a branch.
   */
  Branch = "BRANCH",
  /**
   * Open draft changesets. The request is refused before anything is published
   * when a selected workspace's code host type does not support draft changesets.
   */
  Draft = "DRAFT",
  /** Open changesets ready for review. */
  Ready = "READY",
}

/** The activity status of a batch change agent. */
export enum BatchChangeAgentStatus {
  /** Nothing is happening. */
  Idle = "IDLE",
  /** The agent is processing, or the underlying batch change has in-flight work. */
  Running = "RUNNING",
  /** The agent has been stopped and will not accept new work. */
  Stopped = "STOPPED",
  /** The agent is waiting for the user to answer a pending ask_user tool call. */
  WaitingForUser = "WAITING_FOR_USER",
}

/**
 * An identity retained across retries of an instruction for the active run.
 * A resend with the same clientID returns the original receipt in its current state.
 */
export type BatchChangeAgentSteerInput = {
  /** A client-generated identity retained when retrying this submission. */
  clientID: Scalars["String"]["input"];
};

/** The durable lifecycle of an instruction submitted to a running agent. */
export enum BatchChangeAgentSteerState {
  /** Waiting to be added to model context. */
  Pending = "PENDING",
  /** Recorded in the transcript for model context and retry replay. */
  Recorded = "RECORDED",
  /** Returned to its author because the run ended before recording it. */
  Returned = "RETURNED",
  /** Withdrawn or discarded by its author. */
  Withdrawn = "WITHDRAWN",
}

/** The role of the user who stopped the agent. */
export enum BatchChangeAgentStoppedBy {
  Admin = "ADMIN",
  Owner = "OWNER",
}

/** Input for a text content block. */
export type BatchChangeAgentTextBlockInput = {
  /** The text content of the block. */
  text: Scalars["String"]["input"];
};

/**
 * The kind of a batch change agent thread entry. Each kind corresponds to one
 * implementation of BatchChangeAgentThreadEntry.
 */
export enum BatchChangeAgentThreadEntryKind {
  /** A BatchChangeAgentAssistantTextThreadEntry. */
  AssistantText = "ASSISTANT_TEXT",
  /** A BatchChangeAgentCompactionThreadEntry. */
  Compaction = "COMPACTION",
  /** A BatchChangeAgentErrorThreadEntry. */
  Error = "ERROR",
  /** A BatchChangeAgentThinkingThreadEntry. */
  Thinking = "THINKING",
  /** A BatchChangeAgentToolCallThreadEntry. */
  ToolCall = "TOOL_CALL",
  /** A BatchChangeAgentToolResultThreadEntry. */
  ToolResult = "TOOL_RESULT",
  /** A BatchChangeAgentUserMessageThreadEntry. */
  UserMessage = "USER_MESSAGE",
  /** A BatchChangeAgentUserSteerThreadEntry. */
  UserSteer = "USER_STEER",
}

/** The execution state of a batch change agent thread. */
export enum BatchChangeAgentThreadState {
  Idle = "IDLE",
  Processing = "PROCESSING",
  WaitingForUser = "WAITING_FOR_USER",
}

/**
 * A human's decision for a pending tool-approval gate. These are the only valid
 * choices.
 */
export enum BatchChangeAgentToolApprovalDecision {
  /** Approve the gate and return that decision to the agent. */
  Allow = "ALLOW",
  /**
   * Reject the gated tool call but send the agent free-text feedback (note) so
   * it can revise and try again.
   */
  RequestChanges = "REQUEST_CHANGES",
}

/**
 * How far an ALLOW decision extends beyond the gated call itself. Non-ONCE scopes
 * persist per-secret grants for the secrets named in the approval's findings, so
 * the approval gate does not ask about those secrets again.
 */
export enum BatchChangeAgentToolApprovalGrantScope {
  /**
   * Also grant the findings' secrets to the granting user across all of their
   * current and future agents.
   */
  AllUserAgents = "ALL_USER_AGENTS",
  /** Approve only this call. The default; no grants are persisted. */
  Once = "ONCE",
  /**
   * Also grant the findings' secrets to this agent, covering all of its
   * threads, for the lifetime of the agent.
   */
  SingleAgent = "SINGLE_AGENT",
}

/** Who can find a batch change agent. */
export enum BatchChangeAgentVisibility {
  /** Listed for every user with access to Agentic Batch Changes. */
  Global = "GLOBAL",
  /** Reachable only by the owner and through the share link. */
  LinkOnly = "LINK_ONLY",
}

/** Reasons a selected workspace may not be queued. */
export enum BatchChangeAgentWorkspaceActionRejectionCode {
  AlreadyHasExecution = "ALREADY_HAS_EXECUTION",
  /** The selected changeset is already published. */
  AlreadyPublished = "ALREADY_PUBLISHED",
  /** The selected changeset was already pushed as a branch. */
  AlreadyPushed = "ALREADY_PUSHED",
  CachedResult = "CACHED_RESULT",
  Ignored = "IGNORED",
  /** The selected workspace has no changeset changes to publish. */
  NoChanges = "NO_CHANGES",
  NoLongerExecutable = "NO_LONGER_EXECUTABLE",
  /** The workspace is outside the current publication grant. */
  OutsideGrant = "OUTSIDE_GRANT",
  /**
   * A publication of a selected changeset is still pending: a queued job or an
   * unfinished reconcile. That changeset gets no second job; Apply still applies
   * any newer results, which the pending publication publishes. The workspace's
   * other changesets are queued as usual; when one is, the workspace is also in
   * queuedWorkspaceIDs and the inbox record.
   */
  PublicationPending = "PUBLICATION_PENDING",
  RepoExcluded = "REPO_EXCLUDED",
  RetryFailed = "RETRY_FAILED",
  Skipped = "SKIPPED",
  Unsupported = "UNSUPPORTED",
  WorkspaceNotFound = "WORKSPACE_NOT_FOUND",
}

/** The filter arguments of BatchSpecWorkspaceResolution.workspaces. */
export type BatchChangeAgentWorkspaceFilterInput = {
  /** The search argument of BatchSpecWorkspaceResolution.workspaces. */
  search?: InputMaybe<Scalars["String"]["input"]>;
  /** The state argument of BatchSpecWorkspaceResolution.workspaces. */
  state?: InputMaybe<BatchSpecWorkspaceState>;
};

/**
 * Input for a workspace reference content block. Identifies a single workspace
 * the user selected in the workspace explorer so the agent can focus on it.
 */
export type BatchChangeAgentWorkspaceReferenceBlockInput = {
  /** The branch the workspace targets. */
  branch?: InputMaybe<Scalars["String"]["input"]>;
  /** The working-directory path within the repository, for monorepo workspaces. */
  path?: InputMaybe<Scalars["String"]["input"]>;
  /** The repository name of the workspace (for example, github.com/org/repo). */
  repo: Scalars["String"]["input"];
};

/** Which agents of a user a list covers. */
export enum BatchChangeAgentsAccess {
  /** Agents the user owns. */
  Owned = "OWNED",
  /** Agents others own on which the user holds an active viewer or collaborator grant. */
  Shared = "SHARED",
}

/** Which agents a cross-owner agent list covers. */
export enum BatchChangeAgentsScope {
  /**
   * Every active agent on the instance regardless of visibility or the sharing
   * site setting. Requires the BATCH_CHANGE_AGENT_ADMINISTRATION#MANAGE permission.
   */
  All = "ALL",
  /**
   * Every owner's GLOBAL agents plus the viewer's own LINK_ONLY ones, only while
   * the experimentalFeatures.batchChanges.agenticBatchChanges.sharing site
   * setting is "global".
   */
  Discoverable = "DISCOVERABLE",
}

/** Ordering options for User.batchChangeAgents. */
export enum BatchChangeAgentsSortOrder {
  /**
   * Agents waiting on the user first, then by most recent activity (see
   * BatchChangeAgent.lastActivityAt).
   */
  Attention = "ATTENTION",
  /** Most recently created first. */
  CreatedDesc = "CREATED_DESC",
  /** Alphabetical by title. */
  TitleAsc = "TITLE_ASC",
}

/** The state of the batch change. */
export enum BatchChangeState {
  Closed = "CLOSED",
  Draft = "DRAFT",
  Open = "OPEN",
}

/** Verification status for a Batch Changes SSH key on the credential's code host. */
export enum BatchChangesCredentialSshKeyStatus {
  /** Sourcegraph found the generated SSH key on the authenticated GitHub user's account. */
  Configured = "CONFIGURED",
  /** Sourcegraph did not find the generated SSH key on the authenticated GitHub user's account. */
  NotConfigured = "NOT_CONFIGURED",
  /** Sourcegraph cannot check this credential's SSH key on the code host. */
  NotSupported = "NOT_SUPPORTED",
  /**
   * Sourcegraph could not verify whether the key is configured, for example because the credential
   * does not have permission to list GitHub SSH keys.
   */
  Unknown = "UNKNOWN",
}

/** This enum declares all supported sorting orders for batch changes. */
export enum BatchChangesSortOrder {
  /** Sort alphabetically in ascending order. */
  AlphabeticalAscending = "ALPHABETICAL_ASCENDING",
  /** Sort alphabetically in descending order. */
  AlphabeticalDescending = "ALPHABETICAL_DESCENDING",
  /** Sort by id in descending order (newest first). */
  NewestFirst = "NEWEST_FIRST",
  /** Sort by id in ascending order (oldest first). */
  OldestFirst = "OLDEST_FIRST",
}

/** Enum for filtering batch spec library records by type. */
export enum BatchSpecLibraryRecordType {
  /** Records that don't have library variables (examples). */
  Example = "EXAMPLE",
  /** Records that have library variables (templates). */
  Template = "TEMPLATE",
}

/** Input type for creating or updating a batch spec library variable. */
export type BatchSpecLibraryVariableInput = {
  /** The description of the library variable. */
  description: Scalars["String"]["input"];
  /** The display name of the library variable. The frontend will show the value of `name` if displayName is omitted. */
  displayName?: InputMaybe<Scalars["String"]["input"]>;
  /** If the variable is mandatory when filling out values. */
  mandatory: Scalars["Boolean"]["input"];
  /** The name of the library variable. */
  name: Scalars["String"]["input"];
  /** The regex pattern to match against in the batch spec. */
  pattern: Scalars["String"]["input"];
};

/** The possible sources of a batch spec. */
export enum BatchSpecSource {
  /** The spec was created from the local src-cli workflow. */
  Local = "LOCAL",
  /**
   * This spec was created for remote server-side execution, e.g. from the web UI editor,
   * or with src batch remote.
   */
  Remote = "REMOTE",
}

/** The possible states of a batch spec. */
export enum BatchSpecState {
  /** The execution has been canceled. */
  Canceled = "CANCELED",
  /** The execution is being canceled. */
  Canceling = "CANCELING",
  /** This spec was processed successfully. */
  Completed = "COMPLETED",
  /** This spec failed to be processed. */
  Failed = "FAILED",
  /** The spec is not yet enqueued for processing. */
  Pending = "PENDING",
  /** This spec is being processed. */
  Processing = "PROCESSING",
  /** This spec is queued to be processed. */
  Queued = "QUEUED",
}

/** Input for the renderBatchSpecTemplateWithVariables query. */
export type BatchSpecTemplateVariableInput = {
  /** The ID of the variable. */
  id: Scalars["ID"]["input"];
  /** The value of the variable. */
  value: Scalars["String"]["input"];
};

/** State of the workspace resolution. */
export enum BatchSpecWorkspaceResolutionState {
  /** Resolving workspaces finished successfully. */
  Completed = "COMPLETED",
  /** An error occured while resolving workspaces. Will be retried eventually. */
  Errored = "ERRORED",
  /** A fatal error occured while resolving workspaces. No retries will be made. */
  Failed = "FAILED",
  /** Currently resolving workspaces. */
  Processing = "PROCESSING",
  /** Not yet started resolving. Will be picked up by a worker eventually. */
  Queued = "QUEUED",
}

/**
 * Which run supplies the result currently shown for a workspace. This is an
 * explicit result-source contract rather than a client inference from nullable
 * fields; hidden workspaces expose it even though they do not expose previousRun.
 */
export enum BatchSpecWorkspaceResultState {
  /** The current workspace has produced a result, including an empty result. */
  Current = "CURRENT",
  /** Neither the current workspace nor a prior run has produced a result. */
  None = "NONE",
  /** The most recent prior run supplies the result until this workspace runs. */
  Previous = "PREVIOUS",
}

/** The states a workspace can be in. */
export enum BatchSpecWorkspaceState {
  /** Execution has been canceled. */
  Canceled = "CANCELED",
  /** Execution is being canceled. This is an async process. */
  Canceling = "CANCELING",
  /** Execution finished successfully. */
  Completed = "COMPLETED",
  /** A fatal error occured while executing. No retries will be made. */
  Failed = "FAILED",
  /** The workspace is not yet enqueued for execution. */
  Pending = "PENDING",
  /** Currently executing on the workspace. */
  Processing = "PROCESSING",
  /** Not yet started executing. Will be picked up by a worker eventually. */
  Queued = "QUEUED",
  /**
   * The workspace will not be enqueued for execution, because either the
   * workspace is unsupported/ignored or has 0 steps to execute.
   */
  Skipped = "SKIPPED",
}

/**
 * Field to order a workspace connection by. The direction is controlled
 * separately by the `direction` argument.
 */
export enum BatchSpecWorkspacesOrderBy {
  /**
   * Order by the total size of the produced diff (added + deleted lines, summed
   * over the workspace's changeset specs — the same total the `diffStat` field
   * exposes). Workspaces without a diff (not yet executed, skipped, or no
   * changesets) sort last in ascending order. Workspaces in repositories the
   * viewer cannot access sort as if they had no diff, so their position does
   * not reveal the size of a diff the viewer cannot see.
   */
  DiffSize = "DIFF_SIZE",
  /**
   * Order by execution time (counting to now while a workspace is still
   * running). Workspaces that have not started sort last in ascending order.
   */
  Duration = "DURATION",
  /**
   * Order by the finished-at timestamp of the workspace's latest execution
   * job (the same timestamp exposed as `finishedAt`, with workspace ID
   * breaking ties). Workspaces that have not finished sort last in descending
   * order (first in ascending).
   */
  FinishedAt = "FINISHED_AT",
  /**
   * Order by repository name, then by branch, with workspace ID as a final
   * tiebreaker. This backs the combined "Repository · branch" column.
   */
  Repository = "REPOSITORY",
  /**
   * Order by run state, surfacing workspaces that need attention first:
   * Failed, Canceled, Canceling, Processing, Queued, Pending, Skipped,
   * Completed (workspace ID breaks ties).
   */
  State = "STATE",
}

/** Brand asset URLs for a specific theme. */
export type BrandAssetsInput = {
  /** URL to the logo image. */
  logo?: InputMaybe<Scalars["String"]["input"]>;
  /** URL to the search symbol icon. */
  symbol?: InputMaybe<Scalars["String"]["input"]>;
};

/** Branding configuration for the Sourcegraph instance. */
export type BrandingInput = {
  /** Custom brand name. Defaults to "Sourcegraph". */
  brandName?: InputMaybe<Scalars["String"]["input"]>;
  /** Brand assets for the dark theme. */
  dark?: InputMaybe<BrandAssetsInput>;
  /** URL of the favicon. */
  favicon?: InputMaybe<Scalars["String"]["input"]>;
  /** Brand assets for the light theme. */
  light?: InputMaybe<BrandAssetsInput>;
};

/** All valid states a bulk operation can be in. */
export enum BulkOperationState {
  /** No operations are still running and all of them finished without error. */
  Completed = "COMPLETED",
  /** No operations are still running and at least one of them finished with an error. */
  Failed = "FAILED",
  /** The bulk operation is still processing on some changesets. */
  Processing = "PROCESSING",
}

/** The available types of jobs that can be run over a batch change. */
export enum BulkOperationType {
  /** Enable auto-merge for changesets (experimental, GitHub only). */
  AutoMerge = "AUTO_MERGE",
  /** Bulk close changesets. */
  Close = "CLOSE",
  /** Bulk post comments over all involved changesets. */
  Comment = "COMMENT",
  /** Bulk detach changesets from a batch change. */
  Detach = "DETACH",
  /** Export changesets. */
  Export = "EXPORT",
  /** Bulk merge changesets. */
  Merge = "MERGE",
  /** Bulk publish changesets. */
  Publish = "PUBLISH",
  /** Push code to a code host without making a merge request. */
  PushOnly = "PUSH_ONLY",
  /** Rebase changesets. */
  Rebase = "REBASE",
  /** Bulk reenqueue failed changesets. */
  Reenqueue = "REENQUEUE",
  /** Sync changeset status from the code host. */
  Sync = "SYNC",
}

/** Input for cancelBatchChangeAgentQueuedMessage. */
export type CancelBatchChangeAgentQueuedMessageInput = {
  /** The ID of the queued message. */
  id: Scalars["ID"]["input"];
};

/** Input for cancelBatchChangeAgentThreadMessage. */
export type CancelBatchChangeAgentThreadMessageInput = {
  /** The ID of the message to cancel. */
  messageID: Scalars["ID"]["input"];
};

/** A status message of a permissions sync job cancellation. */
export enum CancelPermissionsSyncJobResultMessage {
  Error = "ERROR",
  NotFound = "NOT_FOUND",
  Success = "SUCCESS",
}

/**
 * Input for a CA certificate. Either pem or fingerprint must be provided.
 * If fingerprint is provided, the certificate is looked up from existing config.
 */
export type CertificateInput = {
  /**
   * SHA-256 fingerprint of an existing certificate. Used to look up the
   * certificate from the current configuration when pem is "REDACTED".
   */
  fingerprint?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * PEM-encoded certificate. Use "REDACTED" if the certificate should be
   * preserved from the existing configuration (requires fingerprint).
   */
  pem: Scalars["String"]["input"];
};

/** Labels to add to or remove from one changeset. */
export type ChangeChangeRequestLabelsInput = {
  /** The changeset to change the labels of. */
  changeRequest: Scalars["ID"]["input"];
  /** The IDs of the labels, from ChangeRequestLabel.id. At most 100. */
  labels: Array<Scalars["ID"]["input"]>;
};

/** Compares a boolean. Set at most one field. */
export type ChangeRequestBooleanComparator = {
  /** Equals the given value. */
  eq?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** Does not equal the given value. */
  neq?: InputMaybe<Scalars["Boolean"]["input"]>;
};

/**
 * A check's execution state or conclusion. PENDING does not imply execution
 * started. BLOCKED includes manual waits and required actions. Unrecognized
 * provider states and GitHub's STALE conclusion are UNKNOWN, never success.
 * An aged cached result retains its reported status; see ChangeRequestCI.syncedAt.
 */
export enum ChangeRequestCiCheckStatus {
  Blocked = "BLOCKED",
  Canceled = "CANCELED",
  Failed = "FAILED",
  InProgress = "IN_PROGRESS",
  Neutral = "NEUTRAL",
  Pending = "PENDING",
  Queued = "QUEUED",
  Skipped = "SKIPPED",
  Success = "SUCCESS",
  Unknown = "UNKNOWN",
}

/**
 * Code-host aggregate CI state. SUCCESS follows the host's semantics, which may
 * accept skipped, neutral, or allowed-failure checks. It does not guarantee that
 * every check passed or that the change request is mergeable. UNKNOWN includes
 * hosts without a supported aggregate result; it is never treated as success.
 */
export enum ChangeRequestCiStatus {
  Failed = "FAILED",
  NoChecks = "NO_CHECKS",
  Pending = "PENDING",
  Success = "SUCCESS",
  Unknown = "UNKNOWN",
}

/**
 * Snapshot retrieval state. READY with an empty list means no checks; ERROR
 * means retrieval failed, not that CI failed. UNSUPPORTED means no adapter exists.
 */
export enum ChangeRequestCiSyncState {
  Error = "ERROR",
  Pending = "PENDING",
  Ready = "READY",
  Unsupported = "UNSUPPORTED",
}

/** An account on a code host, identified by its login. */
export type ChangeRequestCodeHostAccountInput = {
  /** The code host's base URL, ignoring a trailing slash. */
  codeHostURL: Scalars["String"]["input"];
  /**
   * The account's case-insensitive login on the code host, as stored when the
   * change request was last synchronized.
   */
  login: Scalars["String"]["input"];
};

/** Input for adding or removing a reaction to a change request comment. */
export type ChangeRequestCommentReactionInput = {
  /** The comment to react to. */
  comment: Scalars["ID"]["input"];
  /** The reaction's emoji. */
  emoji: Scalars["String"]["input"];
};

/** Whether the code host has a comment's latest text or deletion. */
export enum ChangeRequestCommentSyncState {
  /** The code host refused it or didn't respond. */
  Failed = "FAILED",
  /** It is being posted to the code host. */
  Pending = "PENDING",
  /** The code host has it. */
  Synced = "SYNCED",
}

/** Compares a date. Together, gte and lt select a half-open range. */
export type ChangeRequestDateComparator = {
  /** Is at or after the given time. */
  gte?: InputMaybe<Scalars["DateTime"]["input"]>;
  /** Is before the given time. */
  lt?: InputMaybe<Scalars["DateTime"]["input"]>;
};

/** What a change request discussion is about. */
export enum ChangeRequestDiscussionKind {
  /** Comments on a whole file. */
  File = "FILE",
  /** A comment on the whole change request. */
  General = "GENERAL",
  /** Comments on lines of a file. */
  Line = "LINE",
  /** The summary of a review. */
  Review = "REVIEW",
}

/** The state of a review whose summary is a discussion. */
export enum ChangeRequestDiscussionReviewState {
  /** The reviewer approved the change request. */
  Approved = "APPROVED",
  /** The reviewer requested changes. */
  ChangesRequested = "CHANGES_REQUESTED",
  /** The reviewer commented without approving or requesting changes. */
  Commented = "COMMENTED",
  /** The review was dismissed. */
  Dismissed = "DISMISSED",
}

/** Suggested review attention, not a guarantee of correctness or safety. */
export enum ChangeRequestFileCategory {
  /**
   * Files that need careful review. A group of them lists its files in review
   * order, most important first.
   */
  Important = "IMPORTANT",
  /** Lower-priority files, such as wiring, tests, generated output, or mechanical edits. */
  Other = "OTHER",
}

/** The lifecycle of file grouping generation. Retryable failures remain QUEUED. */
export enum ChangeRequestFileGroupingStatus {
  Completed = "COMPLETED",
  Failed = "FAILED",
  Processing = "PROCESSING",
  Queued = "QUEUED",
  Skipped = "SKIPPED",
}

/**
 * Filters for synchronized change requests. All supplied filters and all
 * comparator fields within a filter are combined. Omitted filters and
 * comparator fields are unrestricted.
 */
export type ChangeRequestFilter = {
  /**
   * The author. A Sourcegraph user matches linked code-host accounts or verified
   * emails in the stored payload. A code-host account matches its login on that
   * code host. Currently supports GitHub, so nin matches all change requests on
   * other code hosts.
   */
  author?: InputMaybe<ChangeRequestParticipantComparator>;
  /**
   * When the change request was closed on the code host. Excludes change
   * requests that were not closed. Code hosts such as GitHub also report a close
   * time for merged change requests.
   */
  closedAt?: InputMaybe<ChangeRequestDateComparator>;
  /** The code-host base URL. Equality ignores a trailing slash. */
  codeHostURL?: InputMaybe<ChangeRequestStringComparator>;
  /** When the change request was created on the code host. */
  createdAt?: InputMaybe<ChangeRequestDateComparator>;
  /** Whether the change request is a draft. */
  draft?: InputMaybe<ChangeRequestBooleanComparator>;
  /**
   * The change request's ID, such as to exclude change requests that a user
   * dismissed.
   */
  id?: InputMaybe<ChangeRequestIdComparator>;
  /**
   * The change request's labels, by name, ignoring case. Currently supports
   * GitHub.
   */
  labels?: InputMaybe<ChangeRequestLabelComparator>;
  /**
   * When the change request was merged. Excludes change requests that were not
   * merged.
   */
  mergedAt?: InputMaybe<ChangeRequestDateComparator>;
  /** The repository name on the code host, such as owner/name. */
  repository?: InputMaybe<ChangeRequestStringComparator>;
  /**
   * Whether the repository is archived on the code host. Omit to include
   * change requests of both archived and active repositories.
   */
  repositoryArchived?: InputMaybe<ChangeRequestBooleanComparator>;
  /**
   * The reviewers from whom a review is currently requested. Does not imply a
   * state or draft filter.
   *
   * A Sourcegraph user includes direct and team requests, unless via restricts
   * them to one of the two. Direct requests match a linked code-host account or
   * verified email in the stored payload. Team requests require a linked GitHub
   * account and app-synchronized membership from the last 30 minutes, so none
   * still matches team requests whose membership is stale. Membership is
   * refreshed periodically using Review GitHub App installations with
   * Organization members: read permission.
   *
   * A code-host account matches only direct requests for its login on that code
   * host. A team matches only requests of the team itself, regardless of its
   * membership. Currently supports GitHub.
   */
  requestedReviewers?: InputMaybe<ChangeRequestParticipantCollectionComparator>;
  /**
   * The code host's overall review status as of the last synchronization. Does
   * not imply a state filter. Currently supports GitHub.
   */
  reviewStatus?: InputMaybe<ChangeRequestReviewStatusComparator>;
  /** The change request's state. */
  state?: InputMaybe<ChangeRequestStateComparator>;
  /** When the change request was last updated on the code host. */
  updatedAt?: InputMaybe<ChangeRequestDateComparator>;
};

/** Compares a change request's ID. Lists contain at most 500 IDs. */
export type ChangeRequestIdComparator = {
  /** Is none of the given change requests. */
  nin?: InputMaybe<Array<Scalars["ID"]["input"]>>;
};

/**
 * Compares a change request's labels by name, ignoring case. Lists contain at
 * most 20 names. A name that no change request has matches nothing and excludes
 * nothing.
 */
export type ChangeRequestLabelComparator = {
  /** Has all of the given labels. An empty list is unrestricted. */
  all?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /** Has none of the given labels. */
  none?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /** Has any of the given labels. An empty list is unrestricted. */
  some?: InputMaybe<Array<Scalars["String"]["input"]>>;
};

/** Merge readiness, distinct from individual CI check results. */
export enum ChangeRequestMergeReadiness {
  /** A known condition or code-host rule prevents merging. */
  Blocked = "BLOCKED",
  /** The code host is still calculating readiness. */
  Checking = "CHECKING",
  /** The viewer can attempt a supported merge method. */
  Ready = "READY",
  /** Merge on the code host; in-app merging is unsupported. */
  Unsupported = "UNSUPPORTED",
}

/**
 * Compares a list of change request participants. Lists contain at most 20
 * participants.
 */
export type ChangeRequestParticipantCollectionComparator = {
  /** None of the given participants is in the list. */
  none?: InputMaybe<Array<ChangeRequestParticipantInput>>;
  /** Any of the given participants is in the list. An empty list is unrestricted. */
  some?: InputMaybe<Array<ChangeRequestParticipantInput>>;
};

/**
 * Compares a single change request participant. Lists contain at most 20
 * participants.
 */
export type ChangeRequestParticipantComparator = {
  /** Is any of the given participants. An empty list is unrestricted. */
  in?: InputMaybe<Array<ChangeRequestParticipantInput>>;
  /** Is none of the given participants. */
  nin?: InputMaybe<Array<ChangeRequestParticipantInput>>;
};

/**
 * A change request participant used in filters. Set exactly one of user,
 * codeHostAccount and team. A Sourcegraph user without linked accounts or
 * verified emails matches nothing for in and some, and excludes nothing for nin
 * and none.
 */
export type ChangeRequestParticipantInput = {
  /** A code-host account, which does not need to be linked to a Sourcegraph user. */
  codeHostAccount?: InputMaybe<ChangeRequestCodeHostAccountInput>;
  /**
   * The ID of a code-host team, as returned by CodeHostTeam.id. Only supported
   * in requestedReviewers.
   */
  team?: InputMaybe<Scalars["ID"]["input"]>;
  /** The ID of a Sourcegraph user. */
  user?: InputMaybe<Scalars["ID"]["input"]>;
  /**
   * How the user's review must have been requested. Only supported together
   * with user in requestedReviewers. Omit to match both direct and team
   * requests.
   */
  via?: InputMaybe<ChangeRequestReviewRequestSource>;
};

/**
 * How much investigation a report's agent may do. More effort takes longer and
 * reads more context.
 */
export enum ChangeRequestReportEffort {
  /** Investigates further, with a larger budget. */
  Deep = "DEEP",
  /** Reads only the diff. Fastest. */
  Quick = "QUICK",
  /** Reads the diff and surrounding files. */
  Standard = "STANDARD",
}

/** The lifecycle of a review report. */
export enum ChangeRequestReportState {
  /** Generation ended with a document. See partial. */
  Completed = "COMPLETED",
  /** Generation ended without a usable document. See failureMessage. */
  Failed = "FAILED",
  /** The agent is working; the document may be partially filled in. */
  Processing = "PROCESSING",
  /** Waiting for a worker. */
  Queued = "QUEUED",
}

/** An action that can be submitted as part of a change-request review. */
export enum ChangeRequestReviewAction {
  Approve = "APPROVE",
  Comment = "COMMENT",
  RequestChanges = "REQUEST_CHANGES",
}

/** A thread of inline comments that is started as part of a review. */
export type ChangeRequestReviewDraftThread = {
  /** The comment as code-host markup. */
  body: Scalars["String"]["input"];
  /** The last line, inclusive, in the file on endSide. */
  endLine: Scalars["Int"]["input"];
  /** The side containing the last line. */
  endSide: DiffAnchorSide;
  /** The path of the commented file in the diff. */
  path: Scalars["String"]["input"];
  /** The first line, inclusive, in the file on startSide. */
  startLine: Scalars["Int"]["input"];
  /** The side containing the first line. */
  startSide: DiffAnchorSide;
};

/** How a review was requested from a user. */
export enum ChangeRequestReviewRequestSource {
  /** The review was requested from the user directly. */
  Direct = "DIRECT",
  /** The review was requested from a team that the user is a member of. */
  Team = "TEAM",
}

/** The verdict of a change-request review. */
export enum ChangeRequestReviewState {
  /** The reviewer approved the change request. */
  Approved = "APPROVED",
  /** The reviewer requested changes. */
  ChangesRequested = "CHANGES_REQUESTED",
}

/** The overall review status of a change request, as reported by its code host. */
export enum ChangeRequestReviewStatus {
  /**
   * The change request is approved, including any approvals its code host
   * requires.
   */
  Approved = "APPROVED",
  /** A reviewer requested changes. */
  ChangesRequested = "CHANGES_REQUESTED",
  /** The code host requires more approving reviews. */
  ReviewRequired = "REVIEW_REQUIRED",
}

/**
 * Compares a change request's review status. A null element stands for change
 * requests without a review status, for which ChangeRequest.reviewStatus is null.
 */
export type ChangeRequestReviewStatusComparator = {
  /** Is any of the given review statuses. An empty list is unrestricted. */
  in?: InputMaybe<Array<InputMaybe<ChangeRequestReviewStatus>>>;
  /** Is none of the given review statuses. */
  nin?: InputMaybe<Array<InputMaybe<ChangeRequestReviewStatus>>>;
};

/** Whether a reviewer is a user or a team. */
export enum ChangeRequestReviewerKind {
  /** A code-host team. */
  Team = "TEAM",
  /** A code-host user. */
  User = "USER",
}

/** The category of a security finding. */
export enum ChangeRequestSecurityFindingKind {
  /** A vulnerability or weakness in the code. */
  Code = "CODE",
  /** A hardcoded secret. */
  Secrets = "SECRETS",
  /** A vulnerable dependency. */
  SupplyChain = "SUPPLY_CHAIN",
}

/** The severity of a security finding. */
export enum ChangeRequestSecurityFindingSeverity {
  Critical = "CRITICAL",
  High = "HIGH",
  Info = "INFO",
  Low = "LOW",
  Medium = "MEDIUM",
}

/** The state of a change request head's security scan. */
export enum ChangeRequestSecurityScanStatus {
  /** The scan completed. */
  Completed = "COMPLETED",
  /**
   * Sourcegraph couldn't get results from the scan service. Sourcegraph retries
   * every few minutes for up to 6 hours.
   */
  Error = "ERROR",
  /** The scan did not complete. */
  Failed = "FAILED",
  /**
   * The scan service does not scan the repository, or no scan of the head
   * finished within 6 hours.
   */
  NotScanned = "NOT_SCANNED",
  /**
   * The scan service has not finished scanning the head. Sourcegraph checks
   * again every few minutes for up to 6 hours.
   */
  Pending = "PENDING",
}

/** The state of a change request. */
export enum ChangeRequestState {
  /** The change request was closed without being merged. */
  Closed = "CLOSED",
  /** The change request was merged. */
  Merged = "MERGED",
  /** The change request is open. */
  Open = "OPEN",
  /** The code host reported a state that Sourcegraph does not recognize. */
  Unknown = "UNKNOWN",
}

/** Compares a change request's state. */
export type ChangeRequestStateComparator = {
  /** Equals the given state. */
  eq?: InputMaybe<ChangeRequestState>;
  /** Is any of the given states. An empty list is unrestricted. */
  in?: InputMaybe<Array<ChangeRequestState>>;
  /** Does not equal the given state. */
  neq?: InputMaybe<ChangeRequestState>;
  /** Is none of the given states. */
  nin?: InputMaybe<Array<ChangeRequestState>>;
};

/** Compares a string, ignoring case. Empty values are unrestricted. */
export type ChangeRequestStringComparator = {
  /** Contains the given value as a literal substring. */
  contains?: InputMaybe<Scalars["String"]["input"]>;
  /** Equals the given value. */
  eq?: InputMaybe<Scalars["String"]["input"]>;
  /** Does not equal the given value. */
  neq?: InputMaybe<Scalars["String"]["input"]>;
  /** Does not contain the given value as a literal substring. */
  notContains?: InputMaybe<Scalars["String"]["input"]>;
};

/** The type of change for a file. */
export enum ChangedFileStatus {
  /** The file was added. */
  Added = "ADDED",
  /** The file was deleted. */
  Deleted = "DELETED",
  /** The file contents were modified. */
  Modified = "MODIFIED",
  /**
   * Git reported a type change (`T` in `git diff-tree --name-status`), meaning the object
   * type changed at the same path (for example, regular file to symlink, symlink to regular
   * file, or file to submodule).
   */
  TypeChanged = "TYPE_CHANGED",
}

/**
 * Identity of a single file within a diff: canonical path plus the src and dst
 * blob OIDs that anchor the viewed state to a specific content snapshot. For
 * markChangedFilesAsUnviewed, srcOID and dstOID are ignored — a delete only
 * matches on path.
 */
export type ChangedFileViewedRef = {
  /**
   * The destination (post-image) blob OID from ChangedFile.dstOID, or null if
   * the file was deleted in this diff.
   */
  dstOID?: InputMaybe<Scalars["GitObjectID"]["input"]>;
  /** The canonical path of the file (post-image path, or pre-image if deleted). */
  path: Scalars["String"]["input"];
  /**
   * The source (pre-image) blob OID from ChangedFile.srcOID, or null if the
   * file was added in this diff.
   */
  srcOID?: InputMaybe<Scalars["GitObjectID"]["input"]>;
};

/** Why a changeset action of a batch change is currently refused. */
export enum ChangesetActionBlockedReason {
  /** The batch change agent was stopped by its owner or an administrator. */
  AgentStopped = "AGENT_STOPPED",
  /**
   * The agent owner has used up their per-user entitlement of published
   * changesets for the current window. See ChangesetActionBlock.until.
   */
  PublishEntitlementExhausted = "PUBLISH_ENTITLEMENT_EXHAUSTED",
  /**
   * The agent owner's published-changesets entitlement has a zero limit:
   * publishing is not permitted and nothing resets.
   */
  PublishNotPermitted = "PUBLISH_NOT_PERMITTED",
  /** The subscription's quota does not cover the batch change's next merged changeset. */
  QuotaExhausted = "QUOTA_EXHAUSTED",
}

/** The state of checks (e.g., for continuous integration) on a changeset. */
export enum ChangesetCheckState {
  /** At least one check failed. */
  Failed = "FAILED",
  /**
   * The code host was reached and confidently reported that no checks are configured
   * on this changeset.
   */
  None = "NONE",
  /** All checks completed successfully. */
  Passed = "PASSED",
  /**
   * At least one check is still running or waiting to run, or the checks have not
   * been retrieved from the code host yet (e.g. the changeset was just published or
   * its head commit was just updated) and may still be on their way.
   */
  Pending = "PENDING",
  /**
   * Check information could not be retrieved from the code host (e.g. GitHub check
   * suites are inaccessible when using a fine-grained access token).
   */
  Unavailable = "UNAVAILABLE",
  /**
   * The current state of the checks could not be determined (e.g. the changeset is
   * not published yet, or the code host reported a status we don't recognize).
   */
  Unknown = "UNKNOWN",
}

/** The state of a changeset on the code host on which it's hosted. */
export enum ChangesetExternalState {
  Closed = "CLOSED",
  Deleted = "DELETED",
  Draft = "DRAFT",
  Merged = "MERGED",
  Open = "OPEN",
  Readonly = "READONLY",
}

/** A stable, user-actionable classification of a changeset reconciliation failure. */
export enum ChangesetFailureReason {
  /** The batch change agent was stopped before the changeset could finish. */
  AgentStopped = "AGENT_STOPPED",
  /** The configured publish credential was rejected by the code host. */
  CredentialRejected = "CREDENTIAL_REJECTED",
  /** GitHub rejected the push because it would expose a private email address. */
  EmailPrivacyRestriction = "EMAIL_PRIVACY_RESTRICTION",
  /** The publication is no longer covered by an approval. */
  GrantRevoked = "GRANT_REVOKED",
  /** The publish credential can access the repository but cannot push to it. */
  MissingWritePermission = "MISSING_WRITE_PERMISSION",
  /** The repository does not exist or the publish credential cannot access it. */
  RepositoryInaccessible = "REPOSITORY_INACCESSIBLE",
}

/** The execution state of a changeset hook event. */
export enum ChangesetHookEventState {
  /** The hook event was canceled before it could finish. */
  Canceled = "CANCELED",
  /** The hook event completed successfully. */
  Completed = "COMPLETED",
  /** The hook event failed but may still be retried. */
  Errored = "ERRORED",
  /** The hook event failed and will not be retried. */
  Failed = "FAILED",
  /** The hook event is currently being processed. */
  Processing = "PROCESSING",
  /** The hook event is queued and waiting to be processed. */
  Queued = "QUEUED",
  /** The durable event was intentionally not executed. */
  Skipped = "SKIPPED",
}

/** Why a changeset hook event was not executed or its result was discarded. */
export enum ChangesetHookSkipReason {
  BatchChangeClosed = "BATCH_CHANGE_CLOSED",
  DefinitionChanged = "DEFINITION_CHANGED",
  DefinitionRemoved = "DEFINITION_REMOVED",
  ExecutionContextChanged = "EXECUTION_CONTEXT_CHANGED",
  MaxAttemptsExhausted = "MAX_ATTEMPTS_EXHAUSTED",
  ResultStale = "RESULT_STALE",
  UnsupportedChangeset = "UNSUPPORTED_CHANGESET",
}

/** The changeset lifecycle event a changeset hook reacts to. */
export enum ChangesetHookType {
  /**
   * The changeset's checks failed on the code host.
   * The product calls these "checks" to stay agnostic to the system producing
   * them; "CI" remains in this enum value only for backward compatibility.
   */
  OnCiFailure = "ON_CI_FAILURE",
  /** The changeset could not be merged because of a merge conflict. */
  OnMergeConflict = "ON_MERGE_CONFLICT",
}

/**
 * Whether a changeset can be merged cleanly into its base branch, as reported by
 * the code host.
 */
export enum ChangesetMergeableState {
  /**
   * The changeset has no merge conflicts, but branch-protection requirements
   * (for example, required signed commits or required status checks) are not
   * satisfied. The code host rejects the merge unless the merging credential is
   * allowed to bypass branch protection.
   */
  Blocked = "BLOCKED",
  /** The changeset has merge conflicts with its base branch. */
  Conflicting = "CONFLICTING",
  /** The changeset can be merged cleanly into its base branch. */
  Mergeable = "MERGEABLE",
  /**
   * The mergeability of the changeset is not yet known. This is the case while
   * the code host is still computing mergeability (e.g. immediately after a
   * push), when the code host does not report mergeability, or when the
   * changeset's data hasn't been synced yet.
   */
  Unknown = "UNKNOWN",
}

/** The publication state of a changeset on Sourcegraph as represented in the `frontend` database's `changesets` table. */
export enum ChangesetPublicationState {
  /** The changeset has been created on the code host. */
  Published = "PUBLISHED",
  /** The changeset has not yet been created on the code host. */
  Unpublished = "UNPUBLISHED",
}

/** The reconciler state of a changeset on Sourcegraph */
export enum ChangesetReconcilerState {
  /** The changeset is not enqueued for processing. */
  Completed = "COMPLETED",
  /**
   * The changeset reconciler ran into a problem while processing the
   * changeset and will retry it for a number of retries.
   */
  Errored = "ERRORED",
  /**
   * The changeset reconciler ran into a problem while processing the
   * changeset that can't be fixed by retrying.
   */
  Failed = "FAILED",
  /**
   * The changeset reconciler is currently computing the delta between the
   * If a delta exists, the reconciler tries to update the state of the
   * changeset on the code host and on Sourcegraph to the desired state.
   */
  Processing = "PROCESSING",
  /** The changeset is enqueued for the reconciler to process it. */
  Queued = "QUEUED",
  /** The changeset is scheduled, and will be enqueued when its turn comes in Sourcegraph's rollout window. */
  Scheduled = "SCHEDULED",
}

/** The review state of a changeset. */
export enum ChangesetReviewState {
  Approved = "APPROVED",
  ChangesRequested = "CHANGES_REQUESTED",
  Commented = "COMMENTED",
  Dismissed = "DISMISSED",
  NotApplicable = "NOT_APPLICABLE",
  Pending = "PENDING",
}

/** This enum declares all operations supported by the reconciler. */
export enum ChangesetSpecOperation {
  /** The changeset is kept in the batch change, but it's marked as archived. */
  Archive = "ARCHIVE",
  /** Enable auto-merge on the changeset (experimental, GitHub only). */
  AutoMerge = "AUTO_MERGE",
  /** Close the changeset on the codehost. */
  Close = "CLOSE",
  /** The changeset is removed from some of the associated batch changes. */
  Detach = "DETACH",
  /** Import an existing changeset from the code host with the ExternalID from the spec. */
  Import = "IMPORT",
  /** Publish a changeset to the codehost. */
  Publish = "PUBLISH",
  /** Publish a changeset to the codehost as a draft changeset. (Only on supported code hosts). */
  PublishDraft = "PUBLISH_DRAFT",
  /** Push a new commit to the code host. */
  Push = "PUSH",
  /** Push code to code host on new branch, but do not start a merge request. */
  PushedOnly = "PUSHED_ONLY",
  /** The changeset is re-added to the batch change. */
  Reattach = "REATTACH",
  /** The changeset is rebased on top of the latest changes on the target branch. */
  Rebase = "REBASE",
  /** Reopen the changeset on the codehost. */
  Reopen = "REOPEN",
  /** Internal operation to get around slow code host updates. */
  Sleep = "SLEEP",
  /** Sync the changeset with the current state on the codehost. */
  Sync = "SYNC",
  /** Move the existing changeset out of being a draft. */
  Undraft = "UNDRAFT",
  /**
   * Update the existing changeset on the codehost. This is purely the changeset resource on the code host,
   * not the git commit. For updates to the commit, see 'PUSH'.
   */
  Update = "UPDATE",
}

/**
 * A ChangesetSpecPublicationStateInput is a tuple containing a changeset spec ID
 * and its desired UI publication state.
 */
export type ChangesetSpecPublicationStateInput = {
  /** The changeset spec ID. */
  changesetSpec: Scalars["ID"]["input"];
  /** The desired publication state. */
  publicationState: Scalars["PublishedValue"]["input"];
};

/** The type of the changeset spec. */
export enum ChangesetSpecType {
  /** References a branch and a patch to be applied to create the changeset from. */
  Branch = "BRANCH",
  /** References an existing changeset on a code host to be imported. */
  Existing = "EXISTING",
}

/** The state a changeset is currently in, when viewed in the UI. In the frontend React app, this corresponds to a changeset's ChangesetSpecPublicationStateInput.publicationState value. */
export enum ChangesetState {
  /** The changeset is published, not being reconciled and closed on the code host. */
  Closed = "CLOSED",
  /** The changeset is published, not being reconciled and has been deleted on the code host. */
  Deleted = "DELETED",
  /** The changeset is published, not being reconciled and in draft state on the code host. */
  Draft = "DRAFT",
  /**
   * The changeset reconciler ran into a problem while processing the
   * changeset that can't be fixed by retrying.
   */
  Failed = "FAILED",
  /** The changeset is published, not being reconciled and merged on the code host. */
  Merged = "MERGED",
  /** The changeset is published, not being reconciled and open on the code host. */
  Open = "OPEN",
  /**
   * The changeset reconciler is currently computing the delta between the
   * If a delta exists, the reconciler tries to update the state of the
   * changeset on the code host and on Sourcegraph to the desired state.
   */
  Processing = "PROCESSING",
  /** The changeset has not been published, but code has been pushed to a branch on the code host. Note: this is NOT an *operation*, this is the state of code on the code host. */
  PushedOnly = "PUSHED_ONLY",
  /**
   * The changeset is published, and is now read-only, most likely due to the
   * repository being archived.
   */
  Readonly = "READONLY",
  /**
   * The changeset reconciler ran into a problem while processing the
   * changeset and will retry it for a number of retries.
   */
  Retrying = "RETRYING",
  /** The changeset is scheduled, and will be enqueued when its turn comes in Sourcegraph's rollout window. */
  Scheduled = "SCHEDULED",
  /** The changeset has not been marked as to be published. */
  Unpublished = "UNPUBLISHED",
}

/**
 * The reason why the sync scheduler is currently skipping syncs of a changeset.
 * While a reason is set, the changeset's sync jobs are retried at a lower
 * priority and with backoff, so they don't starve healthy sync work.
 */
export enum ChangesetSyncSkipReason {
  /**
   * The code host rejected the credential used to sync this changeset as
   * unauthorized, for example because the token was revoked or expired. Syncs
   * use the credential of the user who last applied the batch change, or the
   * global credential if that user has none or the changeset was imported.
   * Replacing the rejected credential resumes syncing.
   */
  CredentialRejected = "CREDENTIAL_REJECTED",
  /**
   * No code host credential can authenticate syncs for this changeset. Adding
   * a batch changes credential for the code host resumes syncing.
   */
  MissingCredentials = "MISSING_CREDENTIALS",
}

/**
 * Field to order a changeset connection by. The direction is controlled
 * separately by the `direction` argument.
 */
export enum ChangesetsOrderBy {
  /** Order by changeset id (creation order). */
  Id = "ID",
  /** Order by repository name. */
  Repository = "REPOSITORY",
  /**
   * Order by changeset lifecycle state (ascending means earliest lifecycle
   * stage first, e.g. unpublished before merged).
   */
  State = "STATE",
  /** Order by changeset spec title. */
  Title = "TITLE",
}

/** How an IdP client was registered. */
export enum ClientRegistrationSource {
  /** Created via RFC 7591 Dynamic Client Registration. */
  Dcr = "DCR",
  /** Created manually by admin. */
  Manual = "MANUAL",
  /** Official Sourcegraph client. */
  Predefined = "PREDEFINED",
}

/** The clone status of a repository. */
export enum CloneStatus {
  Cloned = "CLONED",
  Cloning = "CLONING",
  NotCloned = "NOT_CLONED",
}

/** A request to close one changeset without merging it. */
export type CloseChangeRequestInput = {
  /** The changeset to close. */
  changeRequest: Scalars["ID"]["input"];
};

/** Input type for resetting policies */
export type CodeGraphConfigurationPolicyInput = {
  /**
   * The maximum age of a commit to be considered for precise auto-indexing
   * or syntactic indexing.
   */
  indexCommitMaxAgeHours?: InputMaybe<Scalars["Int"]["input"]>;
  /** Does this policy enable precise auto-indexing? */
  indexingEnabled: Scalars["Boolean"]["input"];
  /** Name of the managed policy */
  name: Scalars["String"]["input"];
  /** Glob pattern matching the name of the matching Git object */
  pattern: Scalars["String"]["input"];
  /** Retention duration (only used if retentionEnabled is true) */
  retentionDurationHours?: InputMaybe<Scalars["Int"]["input"]>;
  /** Describes whether this policy specifies a retention duration or not */
  retentionEnabled: Scalars["Boolean"]["input"];
  /** Does this policy enable syntactic indexing? */
  syntacticIndexingEnabled: Scalars["Boolean"]["input"];
  /** Describes which type of git objects this policy applies to */
  type: GitObjectType;
};

/** EXPERIMENTAL: This type may change in a backwards-incompatible way. */
export type CodeGraphDataFilter = {
  /**
   * If this field is not set, then the codeGraphData API
   * will go through each provenance each provenance one by one
   * in the order Precise -> Syntactic -> SearchBased
   * and stop when some data is available.
   */
  provenance?: InputMaybe<CodeGraphDataProvenanceComparator>;
};

/** EXPERIMENTAL: This type may change in a backwards-incompatible way. */
export enum CodeGraphDataProvenance {
  /**
   * Based on a compiler, a type-checker or a similar data source
   * which doesn't have false positives.
   * Generally, the results are specific to a particular build configuration,
   * such as for a specific OS or CPU, which can matter for
   * codebases having a large amount of platform-specific code.
   */
  Precise = "PRECISE",
  /**
   * Based on a data source that only does textual analysis, say
   * using regular expressions.
   */
  SearchBased = "SEARCH_BASED",
  /**
   * Based on a data source that uses an abstract or concrete syntax
   * tree, but without access to reliable type information.
   */
  Syntactic = "SYNTACTIC",
}

/** EXPERIMENTAL: This type may change in a backwards-incompatible way. */
export type CodeGraphDataProvenanceComparator = {
  /** Checks for exact equality. */
  equals?: InputMaybe<CodeGraphDataProvenance>;
};

/** Describes the status of a permissions sync for a given provider (code host). */
export enum CodeHostStatus {
  Error = "ERROR",
  /**
   * The provider was not synced, for example because the user's external account on it
   * has expired. Stored permissions for the provider were left as they were.
   */
  Skipped = "SKIPPED",
  Success = "SUCCESS",
}

/** What an administrator must do for a run that needs intervention. */
export enum CodeIntelIndexingAgentInterventionKind {
  /** The indexer failed in a way the agent could not work around. */
  IndexerFailure = "INDEXER_FAILURE",
  /** Index jobs need executor secrets that are not configured; see neededSecrets. */
  MissingSecrets = "MISSING_SECRETS",
  Other = "OTHER",
  /** No available indexer can index the repository. */
  UnsupportedProject = "UNSUPPORTED_PROJECT",
}

/** How an auto-indexing configuration agent run ended. */
export enum CodeIntelIndexingAgentRunOutcome {
  /** The agent saved a configuration that produced a successful index. */
  Configured = "CONFIGURED",
  /**
   * The agent exhausted its budget without a working configuration or a specific
   * action for an administrator.
   */
  GaveUp = "GAVE_UP",
  /** An administrator must act before indexing can work; see intervention. */
  NeedsIntervention = "NEEDS_INTERVENTION",
}

/** The processing state of an auto-indexing configuration agent run. */
export enum CodeIntelIndexingAgentRunState {
  Completed = "COMPLETED",
  /** The run hit a transient error and will be retried. */
  Errored = "ERRORED",
  /** The run failed before the agent could record an outcome; see failureMessage. */
  Failed = "FAILED",
  Processing = "PROCESSING",
  Queued = "QUEUED",
}

/** The automated classification or review state of a candidate. Users cannot override it. */
export enum CodeMonitorFindingVerdict {
  /** Automated review determined that the match is not a violation. */
  Dismissed = "DISMISSED",
  /** Automated review found evidence of a violation. */
  Flagged = "FLAGGED",
  /** Automated review could not decide because evidence is missing or ambiguous. */
  NeedsReview = "NEEDS_REVIEW",
  /** Waiting for automated review. */
  Pending = "PENDING",
  /** Raw match: review was disabled or unavailable, not an approval. */
  Unreviewed = "UNREVIEWED",
}

/** The complete experimental monitor configuration. Notifications use the existing Code Monitors channel options. */
export type CodeMonitorRuleInput = {
  /** Explicit notification destinations. Empty means findings are available only in the product. */
  actions: Array<MonitorActionInput>;
  /** Whether scheduled polling is enabled. */
  enabled: Scalars["Boolean"]["input"];
  /** Instructions and exceptions for automated review. */
  instructions: Scalars["String"]["input"];
  /** A short name. */
  name: Scalars["String"]["input"];
  /** The viewer's User ID or an accessible Sourcegraph organization ID. */
  owner: Scalars["ID"]["input"];
  /** A type:diff or type:commit candidate query. */
  query: Scalars["String"]["input"];
  /** Whether to review candidates with AI. Reviews run only while the instance has credits. */
  reviewEnabled: Scalars["Boolean"]["input"];
};

/** The version of the Cody context filters. */
export enum CodyContextFiltersVersion {
  /** Rules defining which repositories Cody may use as context in requests to third-party LLMs. */
  V1 = "V1",
}

/** The commit signing method used for a credential. */
export enum CommitSigningMethod {
  /** Generates an SSH key for commit signing. */
  Ssh = "SSH",
}

/** The reading direction of a diagram. */
export enum CompendiumDiagramFlow {
  Down = "DOWN",
  Right = "RIGHT",
}

/** How an edition came to be stored. */
export enum CompendiumEditionKind {
  /** Written afresh, with a new number. */
  Generation = "GENERATION",
  /**
   * A chapter-level revision of the edition before it, under the same
   * number.
   */
  Revision = "REVISION",
}

/** What drift calls for. */
export enum CompendiumFreshnessRemedy {
  /** The code was reorganized; a new edition is called for. */
  Replan = "REPLAN",
  /** Rewriting the stale chapters is enough. */
  Revise = "REVISE",
}

/** What a commit on a compendium's timeline did. */
export enum CompendiumHistoryEventKind {
  Feature = "FEATURE",
  Fix = "FIX",
  Other = "OTHER",
  Refactor = "REFACTOR",
  Release = "RELEASE",
  Removal = "REMOVAL",
  Revert = "REVERT",
}

/** What a diagram node stands for. */
export enum CompendiumNodeKind {
  Actor = "ACTOR",
  Api = "API",
  Component = "COMPONENT",
  Config = "CONFIG",
  External = "EXTERNAL",
  Function = "FUNCTION",
  Package = "PACKAGE",
  Queue = "QUEUE",
  Service = "SERVICE",
  Store = "STORE",
  Type = "TYPE",
  Ui = "UI",
}

/** How another compendium stands to one. */
export enum CompendiumRelationKind {
  /** It explains the larger thing this one is part of: read it first. */
  Background = "BACKGROUND",
  /** It explains one part of this one more closely: read it after. */
  InDepth = "IN_DEPTH",
  /** It explains a neighboring subsystem. */
  SeeAlso = "SEE_ALSO",
}

/** The generation lifecycle state of a compendium or a requested diagram. */
export enum CompendiumState {
  Completed = "COMPLETED",
  Failed = "FAILED",
  Processing = "PROCESSING",
  Queued = "QUEUED",
}

/** The part of a compendium a Deep Search conversation was asked about. */
export enum CompendiumThreadAnchorKind {
  Chapter = "CHAPTER",
  Compendium = "COMPENDIUM",
  DiagramNode = "DIAGRAM_NODE",
}

/** Input wrapper for completions */
export type CompletionsInput = {
  /** Maximum number of tokens to sample */
  maxTokensToSample: Scalars["Int"]["input"];
  /** List of conversation messages */
  messages: Array<Message>;
  /** Temperature for sampling - higher means more random completions */
  temperature: Scalars["Float"]["input"];
  /** Number of highest probability completions to return */
  topK: Scalars["Int"]["input"];
  /** Probability threshold for inclusion in results */
  topP: Scalars["Int"]["input"];
};

/**
 * DEPRECATED: This type was renamed to SettingsEdit.
 * NOTE: GraphQL does not support @deprecated directives on INPUT_FIELD_DEFINITION (input fields).
 */
export type ConfigurationEdit = {
  /** DEPRECATED */
  keyPath: Array<KeyPathSegment>;
  /** DEPRECATED */
  value?: InputMaybe<Scalars["JSONValue"]["input"]>;
  /** DEPRECATED */
  valueIsJSONCEncodedString?: InputMaybe<Scalars["Boolean"]["input"]>;
};

/** Input for connecting Semgrep. */
export type ConnectReviewSemgrepInput = {
  /**
   * A Semgrep API token. Sourcegraph validates it, stores it encrypted, and
   * never returns it.
   */
  token: Scalars["String"]["input"];
  /** The Semgrep URL. Defaults to https://semgrep.dev. */
  url?: InputMaybe<Scalars["String"]["input"]>;
};

/**
 * A kind of agent that uses connectors. Users turn connectors off for each kind
 * separately.
 */
export enum ConnectorAgent {
  /** The batch change agent. */
  BatchChangeAgent = "BATCH_CHANGE_AGENT",
  /** The coding agents that change repositories in batch change workspaces. */
  BatchChangeCodingAgent = "BATCH_CHANGE_CODING_AGENT",
}

/** How Sourcegraph authenticates to a connector. */
export enum ConnectorAuthType {
  /**
   * HTTP Basic credentials shared by all users, encoded as base64(username:password).
   * The password can be an API token.
   */
  Basic = "BASIC",
  /** A bearer token shared by all users. */
  Bearer = "BEARER",
  /** The server does not require authentication. */
  None = "NONE",
  /**
   * Every user authorizes the connector with OAuth. Sourcegraph discovers the
   * authorization server from the MCP server.
   */
  Oauth = "OAUTH",
  /**
   * Every user provides their own HTTP Basic credentials, encoded as
   * base64(username:password). The password can be an API token.
   */
  UserBasic = "USER_BASIC",
  /** Every user provides their own API token, which is sent as a bearer token. */
  UserToken = "USER_TOKEN",
}

/** A custom header that Sourcegraph sends with every request to a connector. */
export type ConnectorHeaderInput = {
  /** The header name, such as X-API-Key. */
  name: Scalars["String"]["input"];
  /**
   * The header value. When updating a connector, omit it to keep the current
   * value.
   */
  value?: InputMaybe<Scalars["String"]["input"]>;
};

/** A request to convert one open changeset back to a draft. */
export type ConvertChangeRequestToDraftInput = {
  /** The changeset to convert to a draft. */
  changeRequest: Scalars["ID"]["input"];
};

/** Input for creating an auth provider wizard draft. */
export type CreateAuthProviderWizardDraftInput = {
  /** Optional display name for this draft. */
  displayName?: InputMaybe<Scalars["String"]["input"]>;
  /** The type of wizard. */
  wizardType: AuthWizardType;
};

/** Input for createBatchChangeAgent. */
export type CreateBatchChangeAgentInput = {
  /** The initial user message submitted to the first thread of the new agent. */
  initialMessage: BatchChangeAgentMessageInput;
  /**
   * FOR INTERNAL EVALUATION USE ONLY.
   *
   * Model override for the agent's first thread.
   */
  model?: InputMaybe<Scalars["String"]["input"]>;
};

/** Input for createBatchChangeAgentThread. */
export type CreateBatchChangeAgentThreadInput = {
  /** The ID of the agent that the new thread should belong to. */
  agentID: Scalars["ID"]["input"];
  /**
   * FOR INTERNAL EVALUATION USE ONLY.
   *
   * Model override for this thread.
   */
  model?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Optional display title for the new thread. Server may default this when
   * empty.
   */
  title?: InputMaybe<Scalars["String"]["input"]>;
};

/** Input for creating a batch change with a complete batch spec. */
export type CreateBatchChangeWithSpecInput = {
  /** The name of the batch change to create. */
  name: Scalars["String"]["input"];
  /** The namespace (either a user or organization) that this batch change should belong to. */
  namespace: Scalars["ID"]["input"];
  /**
   * The raw batch spec as YAML (or the equivalent JSON). See
   * https://sourcegraph.com/github.com/sourcegraph/artifacts/-/blob/schemas/batch_spec.schema.json
   * for the JSON Schema that describes the structure of this input.
   */
  rawSpec: Scalars["String"]["input"];
};

/** A request for a review report of a change request's current head. */
export type CreateChangeRequestReportInput = {
  /** The change request to report on. */
  changeRequest: Scalars["ID"]["input"];
  /** How much investigation the agent may do. */
  effort: ChangeRequestReportEffort;
  /**
   * EXPERIMENTAL: Makes the request a follow-up question about this report of
   * the same change request, which the prompt asks. The answer covers the
   * report's revision. Only the report's creator may ask, at most 20 times per
   * report, once the report is COMPLETED.
   */
  parent?: InputMaybe<Scalars["ID"]["input"]>;
  /**
   * What the report should cover and how, in the viewer's words. Must not be
   * blank; at most 4,000 characters.
   */
  prompt: Scalars["String"]["input"];
};

/** What to write a compendium about. */
export type CreateCompendiumInput = {
  /**
   * What the compendium should explain, e.g. "the search backend" or "how batch
   * changes execute a spec".
   */
  request: Scalars["String"]["input"];
  /**
   * Sketches to hand the generator with the request, as data URLs
   * (image/png, image/jpeg, image/gif or image/webp, at most 4 MB each):
   * a hand-drawn diagram of how the reader pictures the subject, a
   * marked-up screenshot, and so on. They inform the compendium's directions
   * and are never shown to readers.
   */
  sketches?: InputMaybe<Array<Scalars["String"]["input"]>>;
};

/** Input for creating a connector. */
export type CreateConnectorInput = {
  /** How Sourcegraph authenticates to the MCP server. */
  authType: ConnectorAuthType;
  /**
   * Required for BASIC. Base64-encoded username:password, without the Basic
   * prefix. The password can be an API token.
   */
  basicToken?: InputMaybe<Scalars["String"]["input"]>;
  /** Required for BEARER. */
  bearerToken?: InputMaybe<Scalars["String"]["input"]>;
  /** Custom headers to send with every request, such as tenant IDs or API keys. */
  headers?: InputMaybe<Array<ConnectorHeaderInput>>;
  /** A human-friendly name, such as "Sourcegraph". */
  name: Scalars["String"]["input"];
  /**
   * For OAUTH, a preregistered OAuth client ID for authorization servers that
   * do not support dynamic client registration.
   */
  oauthClientID?: InputMaybe<Scalars["String"]["input"]>;
  /** The secret of the preregistered OAuth client, if it has one. */
  oauthClientSecret?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Whether the connector is a personal connector of the current user, which
   * only their agents can use.
   */
  personal?: InputMaybe<Scalars["Boolean"]["input"]>;
  /**
   * Prefix of the connector's tool names, such as "sg" for tools named
   * sg_read_file. Lowercase letters, digits, and underscores.
   */
  slug: Scalars["String"]["input"];
  /** The URL of the MCP server's Streamable HTTP endpoint. */
  url: Scalars["String"]["input"];
};

/** Input object for creating a new dashboard. */
export type CreateInsightsDashboardInput = {
  /** Permissions to grant to the dashboard. */
  grants: InsightsPermissionGrantsInput;
  /** Dashboard title. */
  title: Scalars["String"]["input"];
};

/** Input for creating a description link rule. */
export type CreateReviewDescriptionLinkRuleInput = {
  /**
   * Whether identifiers may contain ASCII letters. Otherwise, they consist of
   * digits only.
   */
  alphanumeric: Scalars["Boolean"]["input"];
  /**
   * The case-sensitive text that starts a reference, such as SRC-. It must not
   * contain whitespace, and no other rule may have the same key prefix.
   */
  keyPrefix: Scalars["String"]["input"];
  /**
   * The absolute HTTP(S) URL, or the path on this instance starting with /,
   * that a reference links to. It must contain <num>, which is replaced by the
   * reference's identifier. It may contain <repo> and <host> outside of the
   * host, which are replaced by the repository of the changeset on the code
   * host, such as owner/name, and by its code host as it appears in changeset
   * URLs, such as gh for github.com.
   */
  urlTemplate: Scalars["String"]["input"];
};

/**
 * Denotes information about relationships as in SCIP, but
 * optimized for debugging rather than downstream usability.
 */
export enum DebugScipRelationshipKind {
  IsDefinedBy = "IS_DEFINED_BY",
  IsImplementation = "IS_IMPLEMENTATION",
  IsReference = "IS_REFERENCE",
}

/** Input for deleting a change request review comment. */
export type DeleteChangeRequestReviewCommentInput = {
  /** The comment to delete. */
  comment: Scalars["ID"]["input"];
};

/** The side of a diff containing an anchor. */
export enum DiffAnchorSide {
  Base = "BASE",
  Head = "HEAD",
}

/** The type of content in a hunk line. */
export enum DiffHunkLineType {
  /** Added line. */
  Added = "ADDED",
  /** Deleted line. */
  Deleted = "DELETED",
  /** Unchanged line. */
  Unchanged = "UNCHANGED",
}

/** Classifies why a DiffTour's generation failed. */
export enum DiffTourFailureKind {
  /** The requester was denied by an admin-controlled entitlement. */
  Entitlement = "ENTITLEMENT",
  /** The requester was denied by quota (licensing). */
  Quota = "QUOTA",
}

/** The lifecycle state of a DiffTour. */
export enum DiffTourState {
  /** Generation finished successfully; content fields are populated. */
  Completed = "COMPLETED",
  /** Generation failed. */
  Failed = "FAILED",
  /** Generation is in progress. */
  Processing = "PROCESSING",
  /** Generation is queued but has not started. */
  Queued = "QUEUED",
}

/** A request to stop merging one changeset automatically. */
export type DisableChangeRequestAutoMergeInput = {
  /** The changeset to stop merging automatically. */
  changeRequest: Scalars["ID"]["input"];
};

/**
 * A request to merge exactly the displayed head of one changeset automatically
 * once nothing blocks merging.
 */
export type EnableChangeRequestAutoMergeInput = {
  /** The changeset to merge automatically. */
  changeRequest: Scalars["ID"]["input"];
  /** The head commit the viewer reviewed. Must still match on the code host. */
  expectedHeadOID: Scalars["GitObjectID"]["input"];
  /** The ID of one of the methods returned by codeHostCapabilities.mergeOptions.autoMergeMethods. */
  method: Scalars["String"]["input"];
};

/** EntitlementType represents the available types of entitlements. */
export enum EntitlementType {
  BatchChangesCodingAgent = "BATCH_CHANGES_CODING_AGENT",
  BatchChangesPublishedChangesets = "BATCH_CHANGES_PUBLISHED_CHANGESETS",
  DeepSearch = "DEEP_SEARCH",
  DiffTour = "DIFF_TOUR",
  McpCodeFinder = "MCP_CODE_FINDER",
  SmartHoverSummary = "SMART_HOVER_SUMMARY",
}

/** EntitlementUserGrantsOrderBy enumerates the ways a user grants list can be ordered. */
export enum EntitlementUserGrantsOrderBy {
  Usage = "USAGE",
  Username = "USERNAME",
}

/** EntitlementWindow represents the available time periods for entitlement enforcement. */
export enum EntitlementWindow {
  OneDay = "ONE_DAY",
  OneHour = "ONE_HOUR",
  SevenDays = "SEVEN_DAYS",
  ThirtyDays = "THIRTY_DAYS",
}

/** A description of a user event. */
export type Event = {
  /** The additional argument information. */
  argument?: InputMaybe<Scalars["String"]["input"]>;
  /** The billing ID for the event, used for tagging user events for billing aggregation purposes. */
  billingEventID?: InputMaybe<Scalars["String"]["input"]>;
  /** The product category for the event, used for billing purposes. */
  billingProductCategory?: InputMaybe<Scalars["String"]["input"]>;
  /** The client that this event is being sent from. */
  client?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * An optional cohort ID to identify the user as part of a specific A/B test.
   * The cohort ID is expected to be a date in the form YYYY-MM-DD
   */
  cohortID?: InputMaybe<Scalars["String"]["input"]>;
  /** The site ID that the client was connected to when the event was logged. */
  connectedSiteID?: InputMaybe<Scalars["String"]["input"]>;
  /** Device ID used for Amplitude analytics. Used on Sourcegraph Cloud only. */
  deviceID?: InputMaybe<Scalars["String"]["input"]>;
  /** Device session ID to identify the user's session for analytics. */
  deviceSessionID?: InputMaybe<Scalars["String"]["input"]>;
  /** The name of the event. */
  event: Scalars["String"]["input"];
  /**
   * Event ID used to deduplicate events that occur simultaneously in Amplitude analytics.
   * See https://developers.amplitude.com/docs/http-api-v2#optional-keys. Used on Sourcegraph Cloud only.
   */
  eventID?: InputMaybe<Scalars["Int"]["input"]>;
  /** The first sourcegraph URL visited by the user, stored in a browser cookie. */
  firstSourceURL?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Insert ID used to deduplicate events that re-occur in the event of retries or
   * backfills in Amplitude analytics. See https://developers.amplitude.com/docs/http-api-v2#optional-keys.
   * Used on Sourcegraph Cloud only.
   */
  insertID?: InputMaybe<Scalars["String"]["input"]>;
  /** The last sourcegraph URL visited by the user, stored in a browser cookie. */
  lastSourceURL?: InputMaybe<Scalars["String"]["input"]>;
  /** The original referrer for a user */
  originalReferrer?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Public argument information. PRIVACY: Do NOT include any potentially private information in this field.
   * These properties get sent to our analytics tools for Cloud, so must not include private information,
   * such as search queries or repository names.
   */
  publicArgument?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * An optional referrer parameter for the user's current session.
   * Only captured and stored on Sourcegraph Cloud.
   */
  referrer?: InputMaybe<Scalars["String"]["input"]>;
  /** The sessions first url for a user */
  sessionFirstURL?: InputMaybe<Scalars["String"]["input"]>;
  /** The session referrer for a user */
  sessionReferrer?: InputMaybe<Scalars["String"]["input"]>;
  /** The source of the event. */
  source: EventSource;
  /** The URL when the event was logged. */
  url: Scalars["String"]["input"];
  /** The randomly generated unique user ID stored in a browser cookie. */
  userCookieID: Scalars["String"]["input"];
};

/** Billing IDs for events, used for tagging user events for billing aggregation purposes. */
export enum EventBillingId {
  /** A billable Cody chat event, including manual chats, recipes, and more. */
  CodyChat = "CodyChat",
  /** A billable Cody completion (aka suggestion or autocomplete) event. */
  CodyCompletion = "CodyCompletion",
}

/** The product categories for events, used for billing purposes. */
export enum EventBillingProductCategory {
  /**
   * Used for all events primarily related to the Code Search product, including file and repo pageviews,
   * search actions, code navigation, batch changes, code insights, etc.
   */
  CodeSearch = "CODE_SEARCH",
  /**
   * Used for all events primarily related to the Cody product, including chats, recipes, completions, web
   * chat views, etc.
   */
  Cody = "CODY",
  /**
   * Used for all events related to non-billable, non-product usage (e.g. marketing, CTAs, signed out
   * events, etc.)
   */
  NotBillable = "NOT_BILLABLE",
  /**
   * Used for all billable but shared user interface events, such as administration, authentication, user
   * profile and settings, shared landing pages, etc.
   */
  Shared = "SHARED",
}

/**
 * The product client where events come from.
 *
 * Future additions include:
 * - BITBUCKET_NATIVE_INTEGRATION
 * - GITLAB_NATIVE_INTEGRATION
 * - CHROME_SOURCEGRAPH_EXTENSION
 * - FIREFOX_SOURCEGRAPH_EXTENSION
 * - EDGE_SOURCEGRAPH_EXTENSION
 * - VSCODE_SOURCEGRAPH_EXTENSION (for https://marketplace.visualstudio.com/items?itemName=sourcegraph.sourcegraph)
 * - EMACS_CODY_EXTENSION
 */
export enum EventClient {
  AppBackend = "APP_BACKEND",
  AppWeb = "APP_WEB",
  DotcomBackend = "DOTCOM_BACKEND",
  DotcomWeb = "DOTCOM_WEB",
  JetbrainsCodyExtension = "JETBRAINS_CODY_EXTENSION",
  MarketingWeb = "MARKETING_WEB",
  NeovimCodyExtension = "NEOVIM_CODY_EXTENSION",
  ServerBackend = "SERVER_BACKEND",
  ServerWeb = "SERVER_WEB",
  VscodeCodyExtension = "VSCODE_CODY_EXTENSION",
}

/** The product sources where events can come from. */
export enum EventSource {
  Backend = "BACKEND",
  Codehostintegration = "CODEHOSTINTEGRATION",
  /** DEPRECATED */
  Cody = "CODY",
  Ideextension = "IDEEXTENSION",
  Staticweb = "STATICWEB",
  Web = "WEB",
}

/** Supported status of monitor events. */
export enum EventStatus {
  Error = "ERROR",
  Pending = "PENDING",
  Skipped = "SKIPPED",
  Success = "SUCCESS",
}

/** Why an Executors v3 enrollment request succeeded or failed. */
export enum ExecdEnrollmentAttemptReason {
  /** No enrollment keys are configured. */
  Disabled = "DISABLED",
  /** The manager enrolled. */
  Enrolled = "ENROLLED",
  /**
   * The challenge of the request expired, was already used, or was not
   * issued for the key.
   */
  InvalidChallenge = "INVALID_CHALLENGE",
  /** A key in experimentalFeatures.execd.enrollmentPublicKeys is not valid. */
  InvalidKeyConfiguration = "INVALID_KEY_CONFIGURATION",
  /** The request was malformed. */
  InvalidRequest = "INVALID_REQUEST",
  /** The signature of the request does not verify with the trusted key. */
  InvalidSignature = "INVALID_SIGNATURE",
  /** The key ID of the request is not the ID of a trusted key. */
  KeyNotTrusted = "KEY_NOT_TRUSTED",
  /** Too many enrollment challenges were requested in one minute. */
  RateLimited = "RATE_LIMITED",
  /**
   * Sourcegraph could not complete the request, for example because Redis or
   * the database failed.
   */
  Unavailable = "UNAVAILABLE",
}

/** The enrollment state of the Executors v3 manager. */
export enum ExecdEnrollmentState {
  /** No enrollment keys are configured, so Sourcegraph rejects every enrollment. */
  Disabled = "DISABLED",
  /** The manager enrolled with a key that is still trusted. */
  Enrolled = "ENROLLED",
  /**
   * The manager enrolled with a key that is no longer trusted. Its credential
   * stays valid, but the manager cannot enroll again after it restarts.
   */
  KeyNotTrusted = "KEY_NOT_TRUSTED",
  /** The manager has not enrolled. */
  NotEnrolled = "NOT_ENROLLED",
}

/** The state of an execution in an execd session. */
export enum ExecdExecutionState {
  /** The process exited, with any exit code. */
  Completed = "COMPLETED",
  /**
   * The execution failed outside its process, for example because the session
   * was lost.
   */
  Failed = "FAILED",
  /** Sourcegraph asked the executor to run the command. */
  Requested = "REQUESTED",
  /** The executor started the process. */
  Started = "STARTED",
}

/** Whether an Executors v3 pool accepts new sessions. */
export enum ExecdPoolState {
  /** The pool accepts new sessions up to its maximum. */
  Active = "ACTIVE",
  /**
   * The maximum of the pool is 0. Running sessions continue, and new sessions
   * wait until the pool is active again.
   */
  Draining = "DRAINING",
  /**
   * The pool is no longer configured but still has sessions. The manager
   * rejects new sessions of the pool. The pool disappears when its last session
   * ends.
   */
  Retired = "RETIRED",
}

/** The algorithm of a public key that the execd relay knows. */
export enum ExecdRelayKeyAlgorithm {
  Ed25519 = "ED25519",
  MlDsa_44 = "ML_DSA_44",
  MlDsa_65 = "ML_DSA_65",
  MlDsa_87 = "ML_DSA_87",
}

/** Why an execd relay tunnel closed. */
export enum ExecdRelayTunnelCloseReason {
  /** An administrator closed the tunnel through the relay debug API. */
  DebugClose = "DEBUG_CLOSE",
  /** The initial WebSocket ping failed before the relay could forward requests. */
  InitialPingFailed = "INITIAL_PING_FAILED",
  /** The enrollment key that authenticated the tunnel is no longer trusted. */
  KeyDisallowed = "KEY_DISALLOWED",
  /** The tunnel closed for an unclassified reason. */
  Other = "OTHER",
  /** The gateway closed the tunnel connection. */
  PeerClosed = "PEER_CLOSED",
  /** The gateway did not answer an HTTP/2 liveness ping in time. */
  PingTimeout = "PING_TIMEOUT",
  /** The tunnel connection failed with an HTTP/2 protocol error. */
  ProtocolError = "PROTOCOL_ERROR",
  /** The relay closed the tunnel while shutting down or restarting. */
  Shutdown = "SHUTDOWN",
  /**
   * The relay reported a close reason that this version of Sourcegraph does not
   * recognize yet.
   */
  Unknown = "UNKNOWN",
  /** The relay timed out while writing to the tunnel connection. */
  WriteTimeout = "WRITE_TIMEOUT",
}

/** Why an execd session waits for room in its pool. */
export enum ExecdSessionPoolWaitReason {
  /**
   * The pool is draining: its maximum is 0, so it admits no new sessions
   * until it is active again.
   */
  PoolDraining = "POOL_DRAINING",
  /** The pool has as many sessions as its maximum. */
  PoolFull = "POOL_FULL",
}

/** The state of an execd session. */
export enum ExecdSessionState {
  /** The session is ready and can run commands. */
  Active = "ACTIVE",
  /** Sourcegraph requested the session and waits for it to become ready. */
  Creating = "CREATING",
  /** The manager deleted the session. */
  Deleted = "DELETED",
  /** Sourcegraph asked the manager to delete the session. */
  Deleting = "DELETING",
  /** The session did not become ready or stopped being usable. */
  Failed = "FAILED",
}

/** The compatibility of the executor with the sourcegraph instance. */
export enum ExecutorCompatibility {
  /** Executor version is more than one version behind the Sourcegraph instance. */
  Outdated = "OUTDATED",
  /** Executor is up-to-date with the Sourcegraph instance. */
  UpToDate = "UP_TO_DATE",
  /** Executor version is more than one version ahead of the Sourcegraph instance. */
  VersionAhead = "VERSION_AHEAD",
}

/** Enum of the possible scopes for executor secrets. */
export enum ExecutorSecretScope {
  /** The secret is meant to be used with Batch Changes execution. */
  Batches = "BATCHES",
  /** The secret is meant to be used with Auto-indexing. */
  Codeintel = "CODEINTEL",
}

/** Input for extendBatchChangeAgentCollaborator. */
export type ExtendBatchChangeAgentCollaboratorInput = {
  /** When the grant expires, counted from now. */
  expiresIn: BatchChangeAgentCollaboratorExpiry;
  /** The ID of the collaborator grant to extend. */
  grantID: Scalars["ID"]["input"];
  /** The ID of the agent. */
  id: Scalars["ID"]["input"];
};

/** Whether an external account's recorded grant allows a capability. */
export enum ExternalAccountCapabilityReadiness {
  /** The connection expired or was revoked and must be reconnected. */
  Expired = "EXPIRED",
  /** The recorded grant lacks the capability. Reconnecting may request it. */
  Insufficient = "INSUFFICIENT",
  /** The recorded grant includes the capability. */
  Ready = "READY",
  /** The grant's scopes are unknown. */
  Unknown = "UNKNOWN",
  /** Scopes cannot be interpreted for this code host type. */
  Unsupported = "UNSUPPORTED",
}

/** The outcome of checking an external account's grant. */
export enum ExternalAccountGrantCheckOutcome {
  /** The code host accepted the token. Scopes were recorded if it reported them. */
  Healthy = "HEALTHY",
  /** The code host rejected the token. The connection was marked expired. */
  Invalid = "INVALID",
  /** The connection has no usable token or has already expired. Nothing was requested. */
  Skipped = "SKIPPED",
  /** The connection changed while it was being checked. Nothing was changed. */
  Stale = "STALE",
  /**
   * The check was inconclusive, for example because of a rate limit or network
   * error. Nothing was changed; try again later.
   */
  Transient = "TRANSIENT",
  /** This code host type cannot be checked. Nothing was requested. */
  Unsupported = "UNSUPPORTED",
}

/** A specific kind of external service. */
export enum ExternalServiceKind {
  Awscodecommit = "AWSCODECOMMIT",
  Azuredevops = "AZUREDEVOPS",
  Bitbucketcloud = "BITBUCKETCLOUD",
  Bitbucketserver = "BITBUCKETSERVER",
  Gerrit = "GERRIT",
  Github = "GITHUB",
  Gitlab = "GITLAB",
  Gitolite = "GITOLITE",
  Other = "OTHER",
  Pagure = "PAGURE",
  Perforce = "PERFORCE",
  Phabricator = "PHABRICATOR",
}

/** The property an external service list is ordered by. */
export enum ExternalServiceOrderBy {
  /** Order by ID, i.e. in order of creation. */
  Id = "ID",
  /** Order by the number of repositories the external service yields. */
  RepoCount = "REPO_COUNT",
}

/**
 * The sync status of an external service, derived from its suspension state and
 * the outcome of its most recent finished sync.
 */
export enum ExternalServiceStatus {
  /** The external service is not suspended and its most recent finished sync did not fail. */
  Healthy = "HEALTHY",
  /** The external service is suspended. */
  Suspended = "SUSPENDED",
  /** The external service is not suspended and its most recent finished sync failed. */
  Unhealthy = "UNHEALTHY",
}

/** The possible states of an external service sync job. */
export enum ExternalServiceSyncJobState {
  /** Sync job has been canceled. */
  Canceled = "CANCELED",
  /** Sync job is being canceled. */
  Canceling = "CANCELING",
  /** Sync finished successfully. */
  Completed = "COMPLETED",
  /** An error occurred while syncing. Will be retried eventually. */
  Errored = "ERRORED",
  /** A fatal error occurred while syncing. No retries will be made. */
  Failed = "FAILED",
  /** Currently syncing. */
  Processing = "PROCESSING",
  /** Not yet started. Will be picked up by a worker eventually. */
  Queued = "QUEUED",
}

/** Input for configuring TLS settings in the site configuration. */
export type ExternalTlsConfigInput = {
  /** CA certificates to trust in addition to system CAs. */
  certificates?: InputMaybe<Array<CertificateInput>>;
  /**
   * If true, skip TLS certificate verification for all outgoing connections.
   * WARNING: This makes TLS susceptible to man-in-the-middle attacks.
   */
  insecureSkipVerify: Scalars["Boolean"]["input"];
  /** Mutual TLS (mTLS) configurations for specific hosts. */
  mtlsConfigurations?: InputMaybe<Array<MtlsConfigurationInput>>;
};

/** Additional options when performing a permissions sync. */
export type FetchPermissionsOptions = {
  /**
   * Indicate that any caches added for optimization encountered during this permissions
   * sync should be invalidated.
   */
  invalidateCaches?: InputMaybe<Scalars["Boolean"]["input"]>;
};

/** The side of a diff that a FileDiffMatch belongs to. */
export enum FileDiffMatchSide {
  Base = "BASE",
  Head = "HEAD",
}

/** Input for finalizing an auth provider wizard draft. */
export type FinalizeAuthProviderWizardDraftInput = {
  /** The auth provider wizard draft ID to finalize. */
  id: Scalars["ID"]["input"];
  /** The authentication provider configuration to commit to site config. */
  providerConfig: Scalars["JSONValue"]["input"];
};

/**
 * GitHubAppCapability names something Sourcegraph can do with a GitHub App. Whether an App has a
 * capability is decided by the permissions GitHub reports for it, not by the kind it was created with,
 * so one App can serve several features when it holds the permissions all of them need.
 */
export enum GitHubAppCapability {
  /** Sign users in through the App's OAuth client. */
  AuthProvider = "AUTH_PROVIDER",
  /** Recreate Batch Changes commits through the GitHub API so GitHub marks them as verified. */
  CommitSigning = "COMMIT_SIGNING",
  /** Sync repository permissions through organization and team membership. */
  GroupsCache = "GROUPS_CACHE",
  /** Push branches and open pull requests as a Batch Changes credential. */
  PublishChangesets = "PUBLISH_CHANGESETS",
  /** Sync pull requests, their reviews and their CI status for Review. */
  PullRequestSync = "PULL_REQUEST_SYNC",
  /** Clone repositories and list them for a code host connection. */
  RepoSync = "REPO_SYNC",
}

/** GitHubAppDomain enumerates the domains in which GitHub Apps can be used. */
export enum GitHubAppDomain {
  /** GitHub Apps that are configured for code review agents. */
  AgentsReview = "AGENTS_REVIEW",
  /** GitHub Apps that are configured for batch changes commit signing. */
  Batches = "BATCHES",
  /** GitHub Apps that are configured for repository syncing. */
  Repos = "REPOS",
  /** GitHub Apps that receive pull request and review activity for Review. */
  Review = "REVIEW",
}

/**
 * GitHubAppKind enumerates the purposes GitHub Apps were created for. It only records how an App was
 * set up; what an App can be used for is decided by its permissions (see GitHubApp.capabilities).
 */
export enum GitHubAppKind {
  /** GitHub Apps that are configured for code review agents. */
  AgentsReview = "AGENTS_REVIEW",
  /** GitHub Apps that are configured for commit signing. */
  CommitSigning = "COMMIT_SIGNING",
  /** GitHub Apps that are configured for repo syncing. */
  RepoSync = "REPO_SYNC",
  /** GitHub Apps that receive pull request and review activity for Review. */
  Review = "REVIEW",
  /** GitHub Apps that are configured for a site's batch changes credential. */
  SiteCredential = "SITE_CREDENTIAL",
  /** GitHub Apps that are configured for a user's batch changes credential. */
  UserCredential = "USER_CREDENTIAL",
}

/**
 * The access level of a GitHub App permission. Higher levels include the lower ones: WRITE
 * includes READ.
 */
export enum GitHubAppPermissionLevel {
  /** Administrative access. */
  Admin = "ADMIN",
  /** Read-only access. */
  Read = "READ",
  /** Read and write access. */
  Write = "WRITE",
}

/** The repositories of an account a GitHub App installation has access to. */
export enum GitHubAppRepositorySelection {
  /** All repositories of the account, including ones created later. */
  All = "ALL",
  /** Only the repositories the account owner selected. */
  Selected = "SELECTED",
}

/** All possible types of Git objects. */
export enum GitObjectType {
  /** A Git blob object. */
  GitBlob = "GIT_BLOB",
  /** A Git commit object. */
  GitCommit = "GIT_COMMIT",
  /** A Git tag object. */
  GitTag = "GIT_TAG",
  /** A Git tree object. */
  GitTree = "GIT_TREE",
  /** A Git object of unknown type. */
  GitUnknown = "GIT_UNKNOWN",
}

/** Optimization strategies that can be used for repository optimization */
export enum GitOptimizationStrategy {
  /** Eager strategy forces a full optimization regardless of current state */
  Eager = "EAGER",
  /** Heuristic strategy optimizes only what Git determines needs optimization */
  Heuristic = "HEURISTIC",
}

/** All possible types of Git refs. */
export enum GitRefType {
  /** A Git branch (in refs/heads/). */
  GitBranch = "GIT_BRANCH",
  /** A Git ref that is neither a branch nor tag. */
  GitRefOther = "GIT_REF_OTHER",
  /** A Git tag (in refs/tags/). */
  GitTag = "GIT_TAG",
}

/** Fields that can be grouped on for compute powered or repo stats (LANG and REPO only) insights. */
export enum GroupByField {
  Author = "AUTHOR",
  Date = "DATE",
  Lang = "LANG",
  Path = "PATH",
  Repo = "REPO",
}

/** Input for a happiness feedback submission. */
export type HappinessFeedbackSubmissionInput = {
  /** The path that the happiness feedback will be submitted from. */
  currentPath?: InputMaybe<Scalars["String"]["input"]>;
  /** The feedback text from the user. */
  feedback?: InputMaybe<Scalars["String"]["input"]>;
};

/** A specific highlighted line range to fetch. */
export type HighlightLineRange = {
  /**
   * The last line to fetch (0-indexed, inclusive). Values outside the bounds of the file will
   * automatically be clamped within the valid range.
   */
  endLine: Scalars["Int"]["input"];
  /**
   * The first line to fetch (0-indexed, inclusive). Values outside the bounds of the file will
   * automatically be clamped within the valid range.
   */
  startLine: Scalars["Int"]["input"];
};

/** The format and highlighting to use when requesting highlighting information for a file. */
export enum HighlightResponseFormat {
  /** HTML formatted file content with syntax highlighting. */
  HtmlHighlight = "HTML_HIGHLIGHT",
  /** HTML formatted file content without syntax highlighting. */
  HtmlPlaintext = "HTML_PLAINTEXT",
  /** SCIP highlighting information as JSON. */
  JsonScip = "JSON_SCIP",
}

/** The behavior applied when no provider route matches a model. */
export enum InferenceFallbackMode {
  Block = "BLOCK",
  ModelClass = "MODEL_CLASS",
  Sourcegraph = "SOURCEGRAPH",
}

/** Input for a replacement model configured for a model class. */
export type InferenceFallbackModelInput = {
  /** The model class to replace. */
  modelClass: InferenceModelClass;
  /** The canonical reference of the replacement model. */
  modelRef: Scalars["String"]["input"];
};

/** Inference behavior supported or required by a model. */
export enum InferenceModelCapability {
  ImageInput = "IMAGE_INPUT",
  Reasoning = "REASONING",
  ToolCalling = "TOOL_CALLING",
}

/** A class of model requirements declared by product inference operations. */
export enum InferenceModelClass {
  High = "HIGH",
  ImageGeneration = "IMAGE_GENERATION",
  Low = "LOW",
  Max = "MAX",
  Medium = "MEDIUM",
  Minimal = "MINIMAL",
  Transcription = "TRANSCRIPTION",
}

/** The availability state of a catalog model. */
export enum InferenceModelLifecycle {
  Active = "ACTIVE",
  Retired = "RETIRED",
  Upcoming = "UPCOMING",
}

/** How a model relates to current product usage and the model catalog. */
export enum InferenceModelStatus {
  Active = "ACTIVE",
  Unknown = "UNKNOWN",
  Unused = "UNUSED",
}

/** A provider-hosted tool. Model support does not imply availability on every provider. */
export enum InferenceNativeTool {
  ImageGeneration = "IMAGE_GENERATION",
  WebSearch = "WEB_SEARCH",
}

/** A provider API dialect used to encode an inference request. */
export enum InferenceProtocol {
  AnthropicMessages = "ANTHROPIC_MESSAGES",
  Google = "GOOGLE",
  GoogleAudioTranscriptions = "GOOGLE_AUDIO_TRANSCRIPTIONS",
  OpenaiAudioTranscriptions = "OPENAI_AUDIO_TRANSCRIPTIONS",
  OpenaiChat = "OPENAI_CHAT",
  OpenaiResponses = "OPENAI_RESPONSES",
}

/** Authentication configuration for an inference provider. */
export type InferenceProviderAuthInput = {
  /** An API key, or an empty value to preserve the existing key. */
  apiKey?: InputMaybe<Scalars["String"]["input"]>;
  /** An AWS access key ID, or an empty value to preserve the existing value. */
  awsAccessKeyID?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * The AWS region used for signed requests. For AWS_BEDROCK, it also selects
   * the bedrock-runtime endpoint.
   */
  awsRegion?: InputMaybe<Scalars["String"]["input"]>;
  /** An AWS secret access key, or an empty value to preserve the existing value. */
  awsSecretAccessKey?: InputMaybe<Scalars["String"]["input"]>;
  /** An AWS session token, or an empty value to preserve the existing value. */
  awsSessionToken?: InputMaybe<Scalars["String"]["input"]>;
  /** A bearer token, or an empty value to preserve the existing token. */
  bearerToken?: InputMaybe<Scalars["String"]["input"]>;
  /** A Google service account key as JSON, or an empty value to preserve the existing value. */
  googleCredentialsJSON?: InputMaybe<Scalars["String"]["input"]>;
  /** The authentication method. */
  kind: InferenceProviderAuthenticationKind;
  /**
   * The config ID of the inference OAuth provider to authenticate through.
   * Required for OAUTH.
   */
  oauthProvider?: InputMaybe<Scalars["String"]["input"]>;
};

/** An authentication method accepted when configuring an inference provider. */
export enum InferenceProviderAuthenticationKind {
  ApiKey = "API_KEY",
  Aws = "AWS",
  AzureIdentity = "AZURE_IDENTITY",
  Bearer = "BEARER",
  CustomHeaders = "CUSTOM_HEADERS",
  GoogleAdc = "GOOGLE_ADC",
  GoogleServiceAccount = "GOOGLE_SERVICE_ACCOUNT",
  Oauth = "OAUTH",
}

/** Input for an explicit provider model route. */
export type InferenceProviderExplicitModelRouteInput = {
  /** The canonical product model reference. */
  modelRef: Scalars["String"]["input"];
  /** The model name accepted by the provider. */
  upstreamModelName: Scalars["String"]["input"];
};

/** A custom authentication header for an inference provider. */
export type InferenceProviderHeaderInput = {
  /** The HTTP header name. */
  name: Scalars["String"]["input"];
  /** The HTTP header value, or an empty value to preserve the existing value. */
  value: Scalars["String"]["input"];
};

/** Input for creating or updating an inference provider. */
export type InferenceProviderInput = {
  /** The provider authentication configuration. */
  auth: InferenceProviderAuthInput;
  /** Whether this provider automatically covers compatible models from its publisher. */
  automaticCoverage: Scalars["Boolean"]["input"];
  /**
   * The provider's API base URL, following the vendor SDK convention:
   * the origin for Anthropic APIs (https://api.anthropic.com) and the
   * versioned base for OpenAI APIs (https://api.openai.com/v1). Request paths
   * such as /v1/messages or /chat/completions are appended per protocol.
   * Ignored for GEMINI_ENTERPRISE_AGENT_PLATFORM (derived from googleProjectID
   * and googleLocation) and AWS_BEDROCK (derived from auth.awsRegion).
   */
  endpoint: Scalars["String"]["input"];
  /** Canonical model references excluded from automatic coverage. */
  excludedModelRefs: Array<Scalars["String"]["input"]>;
  /** Model routes to configure explicitly on this provider. */
  explicitModelRoutes: Array<InferenceProviderExplicitModelRouteInput>;
  /**
   * The Google Cloud location, such as global, us, or us-central1. Required for
   * GEMINI_ENTERPRISE_AGENT_PLATFORM; ignored otherwise.
   */
  googleLocation?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * The Google Cloud project ID. Required for GEMINI_ENTERPRISE_AGENT_PLATFORM;
   * ignored otherwise.
   */
  googleProjectID?: InputMaybe<Scalars["String"]["input"]>;
  /** Custom authentication headers. */
  headers?: InputMaybe<Array<InferenceProviderHeaderInput>>;
  /** The provider implementation kind. */
  kind: InferenceProviderKind;
  /** The provider's display name. */
  name: Scalars["String"]["input"];
};

/** An inference provider implementation. */
export enum InferenceProviderKind {
  Anthropic = "ANTHROPIC",
  AnthropicCompatible = "ANTHROPIC_COMPATIBLE",
  AwsBedrock = "AWS_BEDROCK",
  GeminiEnterpriseAgentPlatform = "GEMINI_ENTERPRISE_AGENT_PLATFORM",
  Openai = "OPENAI",
  OpenaiCompatible = "OPENAI_COMPATIBLE",
  Xai = "XAI",
}

/** The reasoning expenditure requested by a product operation. */
export enum InferenceReasoningEffort {
  High = "HIGH",
  Low = "LOW",
  Medium = "MEDIUM",
  Minimal = "MINIMAL",
  None = "NONE",
  Xhigh = "XHIGH",
}

/** The configuration responsible for an effective model route. */
export enum InferenceRouteSource {
  Blocked = "BLOCKED",
  Exact = "EXACT",
  ModelClass = "MODEL_CLASS",
  Policy = "POLICY",
  Sourcegraph = "SOURCEGRAPH",
}

/** Input for updating the inference routing fallback policy. */
export type InferenceRoutingConfigurationInput = {
  /** The behavior to apply when no provider route matches a model. */
  fallbackMode: InferenceFallbackMode;
  /** The replacement models to configure by model class. */
  fallbackModels: Array<InferenceFallbackModelInput>;
};

/** How a product operation requests that reasoning output be returned. */
export enum InferenceThinkingDisplay {
  Omitted = "OMITTED",
  Summarized = "SUMMARIZED",
}

/** Possible queue states */
export enum InsightQueueItemState {
  Completed = "COMPLETED",
  Failed = "FAILED",
  New = "NEW",
  Processing = "PROCESSING",
  Queued = "QUEUED",
  Unknown = "UNKNOWN",
}

/** Input for the default values for filters and aggregates for an insight. */
export type InsightViewControlsInput = {
  /** Input for the default filters for an insight. */
  filters: InsightViewFiltersInput;
  /** Input for series' sort order. */
  seriesDisplayOptions: SeriesDisplayOptionsInput;
};

/** Input for the default values by which the insight is filtered. */
export type InsightViewFiltersInput = {
  /** A regex string for which to exclude repositories in a filter. */
  excludeRepoRegex?: InputMaybe<Scalars["String"]["input"]>;
  /** A regex string for which to include repositories in a filter. */
  includeRepoRegex?: InputMaybe<Scalars["String"]["input"]>;
  /** A list of query based search contexts to include in the filters for the view. */
  searchContexts?: InputMaybe<Array<Scalars["String"]["input"]>>;
};

/** InsightsDashboardOrderBy enumerates the ways an insights dashboards list can be ordered. */
export enum InsightsDashboardOrderBy {
  DashboardId = "DASHBOARD_ID",
  DashboardTitle = "DASHBOARD_TITLE",
}

/** Input object for permissions to grant. */
export type InsightsPermissionGrantsInput = {
  /** Set global to true to grant global permission. */
  global?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** Organizations to grant permissions to. */
  organizations?: InputMaybe<Array<Scalars["ID"]["input"]>>;
  /** Specific users to grant permissions to. */
  users?: InputMaybe<Array<Scalars["ID"]["input"]>>;
};

/** Input for configuring instance settings in the site configuration. */
export type InstanceSettingsInput = {
  /** Branding configuration for the instance. */
  branding?: InputMaybe<BrandingInput>;
  /** Space-separated list of allowed origins for cross-origin HTTP requests. */
  corsOrigin?: InputMaybe<Scalars["String"]["input"]>;
  /** The externally accessible URL for this Sourcegraph instance. */
  externalURL?: InputMaybe<Scalars["String"]["input"]>;
  /** HTML to inject at the bottom of the <body> element on each page. */
  htmlBodyBottom?: InputMaybe<Scalars["String"]["input"]>;
  /** HTML to inject at the top of the <body> element on each page. */
  htmlBodyTop?: InputMaybe<Scalars["String"]["input"]>;
  /** HTML to inject at the bottom of the <head> element on each page. */
  htmlHeadBottom?: InputMaybe<Scalars["String"]["input"]>;
  /** HTML to inject at the top of the <head> element on each page. */
  htmlHeadTop?: InputMaybe<Scalars["String"]["input"]>;
};

/** Input for a repository statistics insight. */
export type InventoryStatsInsightInput = {
  /** The dashboard IDs with which to associate this insight once created. */
  dashboards?: InputMaybe<Array<Scalars["ID"]["input"]>>;
  /** Options for this chart. */
  options: LineChartOptionsInput;
  /** The scope of repositories. */
  repositoryScope: RepositoryScopeInput;
  /** The series metrics to track (max 3: one of each metric type). */
  series: Array<InventoryStatsSeriesInput>;
  /** The scope of time. If provided here it will apply to all series unless overwritten. */
  timeScope?: InputMaybe<TimeScopeInput>;
  /** The default values for filters and aggregates for this chart. */
  viewControls?: InputMaybe<InsightViewControlsInput>;
};

/** Metric types for repository statistics insights. */
export enum InventoryStatsMetric {
  Bytes = "BYTES",
  FileCount = "FILE_COUNT",
  LinesOfCode = "LINES_OF_CODE",
}

/** Required input to generate a preview for a repository statistics insight. */
export type InventoryStatsPreviewInput = {
  /** The scope of repositories. */
  repositoryScope: RepositoryScopeInput;
  /** The series to generate previews for */
  series: Array<InventoryStatsSeriesPreviewInput>;
  /** The scope of time. */
  timeScope: TimeScopeInput;
};

/** Input for a repository statistics insight data series. */
export type InventoryStatsSeriesInput = {
  /** Group by repo or language (optional). */
  groupBy?: InputMaybe<GroupByField>;
  /** The metric to track for this series. */
  metric: InventoryStatsMetric;
  /** Options for this data series. Not used if the metrics will be grouped (labels and colors will be automatically generated). */
  options?: InputMaybe<LineChartDataSeriesOptionsInput>;
  /**
   * The scope of time. This time scope can also be provided at the InventoryStatsInsightInput level.
   * If the scope is provided here it will take priority over any other scope provided at a higher level in the input.
   */
  timeScope?: InputMaybe<TimeScopeInput>;
};

/** Required input to generate a live preview for a repository statistics series. */
export type InventoryStatsSeriesPreviewInput = {
  /** Group by repo or language (optional). */
  groupBy?: InputMaybe<GroupByField>;
  /** A label for the series. Not used if the metrics will be grouped (labels will be automatically generated). */
  label?: InputMaybe<Scalars["String"]["input"]>;
  /** The metric to track for this series. */
  metric: InventoryStatsMetric;
};

/** Input for inviteBatchChangeAgentCollaborator. */
export type InviteBatchChangeAgentCollaboratorInput = {
  /** When the grant expires, counted from now. */
  expiresIn: BatchChangeAgentCollaboratorExpiry;
  /** The ID of the agent. */
  id: Scalars["ID"]["input"];
  /** The ID of the user to invite. */
  user: Scalars["ID"]["input"];
};

/**
 * A segment of a key path that locates a nested JSON value in a root JSON value. Exactly one field in each
 * KeyPathSegment must be non-null.
 * For example, in {"a": [0, {"b": 3}]}, the value 3 is located at the key path ["a", 1, "b"].
 */
export type KeyPathSegment = {
  /** The index of the array at this location to descend into. */
  index?: InputMaybe<Scalars["Int"]["input"]>;
  /** The name of the property in the object at this location to descend into. */
  property?: InputMaybe<Scalars["String"]["input"]>;
};

/** Options for a line chart data series */
export type LineChartDataSeriesOptionsInput = {
  /** The label for the data series. */
  label?: InputMaybe<Scalars["String"]["input"]>;
  /** The line color for the data series. */
  lineColor?: InputMaybe<Scalars["String"]["input"]>;
};

/** Options for a line chart */
export type LineChartOptionsInput = {
  /** The chart title. */
  title?: InputMaybe<Scalars["String"]["input"]>;
};

/** Input for a line chart search insight data series. */
export type LineChartSearchInsightDataSeriesInput = {
  /** Whether or not to generate the timeseries results from the query capture groups. Defaults to false if not provided. */
  generatedFromCaptureGroups?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** The field to group results by. (For compute powered insights only.) */
  groupBy?: InputMaybe<GroupByField>;
  /** Options for this line chart data series. */
  options: LineChartDataSeriesOptionsInput;
  /** The query string. */
  query: Scalars["String"]["input"];
  /**
   * The scope of repositories. The repository scope can be provided at the LineChartSearchInsightInput level.
   * If scope is provided here will take priority of any other scope provide at a higher level in the input.
   */
  repositoryScope?: InputMaybe<RepositoryScopeInput>;
  /** Unique ID for the series. Omit this field if it's a new series. */
  seriesId?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * The scope of time. This time scope can also be provided at the LineChartSearchInsightInput level.
   * If the scope is provided here it will take priority over any other scope provided at a higher level in the input.
   */
  timeScope?: InputMaybe<TimeScopeInput>;
};

/** Input for a line chart search insight. */
export type LineChartSearchInsightInput = {
  /** The dashboard IDs to associate this insight with once created. */
  dashboards?: InputMaybe<Array<Scalars["ID"]["input"]>>;
  /** The list of data series to create (or add) to this insight. */
  dataSeries: Array<LineChartSearchInsightDataSeriesInput>;
  /** The options for this line chart. */
  options: LineChartOptionsInput;
  /** The scope of repositories for the insight. If provided here it will apply to all series unless overwritten. */
  repositoryScope?: InputMaybe<RepositoryScopeInput>;
  /** The scope of time for the insight view. If provided here it will apply to all series unless overwritten. */
  timeScope?: InputMaybe<TimeScopeInput>;
  /** The default values for filters and aggregates for this line chart. */
  viewControls?: InputMaybe<InsightViewControlsInput>;
};

/** Input for configuring mTLS for a specific host. */
export type MtlsConfigurationInput = {
  /** PEM-encoded client certificate, or "REDACTED" to preserve existing. */
  clientCertificate: Scalars["String"]["input"];
  /**
   * SHA-256 fingerprint of the client certificate. Required when clientCertificate
   * is "REDACTED" to look up the certificate from existing configuration.
   */
  clientCertificateFingerprint?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * PEM-encoded private key for the client certificate.
   * If null and an existing configuration exists for this host, the existing key is preserved.
   */
  clientKey?: InputMaybe<Scalars["String"]["input"]>;
  /** The hostname to match for this mTLS configuration (e.g., 'github.example.com'). */
  host: Scalars["String"]["input"];
};

/** Where the viewer stopped reading a change request's discussion. */
export type MarkChangeRequestDiscussionReadInput = {
  /** The change request. */
  changeRequest: Scalars["ID"]["input"];
  /**
   * The newest comment the viewer was shown, usually the first page's
   * ChangeRequestReviewThreadConnection.viewerReadMarker. It may be deleted.
   */
  upTo: Scalars["ID"]["input"];
};

/** A request to mark one draft changeset ready for review. */
export type MarkChangeRequestReadyForReviewInput = {
  /** The changeset to mark ready for review. */
  changeRequest: Scalars["ID"]["input"];
  /**
   * Reviewers to request a review from once it's ready for review, as with
   * requestChangeRequestReviews. If requesting them fails, the changeset stays
   * ready for review and the mutation returns an error.
   */
  reviewers?: InputMaybe<Array<Scalars["ID"]["input"]>>;
};

/**
 * Input for batched mark/unmark-viewed mutations. All files in a single call
 * target the same scope in the same repository. The server does not reload the
 * comparison on write; a bogus input only affects the submitting user's own rows.
 */
export type MarkChangedFilesInput = {
  /**
   * Deprecated: pass scope instead. The base symbolic ref of the comparison
   * (e.g. "main"). If omitted, treated as "HEAD" to match
   * repository.comparison. Ignored if scope is set.
   */
  base?: InputMaybe<Scalars["String"]["input"]>;
  /** The files to act on within this scope. */
  files: Array<ChangedFileViewedRef>;
  /**
   * Deprecated: pass scope instead. The head symbolic ref of the comparison
   * (e.g. "feature"). If omitted, treated as "HEAD" to match
   * repository.comparison. Ignored if scope is set.
   */
  head?: InputMaybe<Scalars["String"]["input"]>;
  /** The repository containing the diff. */
  repository: Scalars["ID"]["input"];
  /**
   * The scope to mark the files in, of at most 1024 bytes, which
   * ChangedFile.viewerHasViewed reads with the same argument.
   *
   * Clients must pass a scope. Omitting it uses "<base>...<head>" of the
   * comparison given by base and head, which is only supported for clients
   * loaded before scopes existed, and will be removed in the next release.
   */
  scope?: InputMaybe<Scalars["String"]["input"]>;
};

/** Describes options for rendering Markdown. */
export type MarkdownOptions = {
  /** A dummy null value (empty input types are not allowed yet). */
  alwaysNil?: InputMaybe<Scalars["String"]["input"]>;
};

/** A request to merge exactly the displayed head of one changeset. */
export type MergeChangeRequestInput = {
  /** The changeset to merge. */
  changeRequest: Scalars["ID"]["input"];
  /** The head commit the viewer reviewed. Must still match on the code host. */
  expectedHeadOID: Scalars["GitObjectID"]["input"];
  /** The ID of one of the methods returned by codeHostCapabilities.mergeOptions. */
  method: Scalars["String"]["input"];
};

/** The merge method to use when auto-merging changesets. */
export enum MergeMethod {
  /** Create a merge commit when merging the changeset. */
  Merge = "MERGE",
  /** Rebase and merge the changeset commits individually. */
  Rebase = "REBASE",
  /** Squash the changeset's commits into one commit and merge it. */
  Squash = "SQUASH",
}

/** Message to or from the LLM */
export type Message = {
  /** Speaker of the message (human/assistant) */
  speaker: SpeakerType;
  /** Text content of the message */
  text: Scalars["String"]["input"];
};

/** The input required to create an action. */
export type MonitorActionInput = {
  /** An email action. */
  email?: InputMaybe<MonitorEmailInput>;
  /** A Slack webhook action. */
  slackWebhook?: InputMaybe<MonitorSlackWebhookInput>;
  /** A webhook action. */
  webhook?: InputMaybe<MonitorWebhookInput>;
};

/** The input required to edit an action. */
export type MonitorEditActionInput = {
  /** An email action. */
  email?: InputMaybe<MonitorEditEmailInput>;
  /** A Slack webhook action. */
  slackWebhook?: InputMaybe<MonitorEditSlackWebhookInput>;
  /** A webhook action. */
  webhook?: InputMaybe<MonitorEditWebhookInput>;
};

/** The input required to edit an email action. */
export type MonitorEditEmailInput = {
  /**
   * The id of an email action. If unset, this will
   * be treated as a new email action and be created
   * rather than updated.
   */
  id?: InputMaybe<Scalars["ID"]["input"]>;
  /** The desired state after the update. */
  update: MonitorEmailInput;
};

/** The input required to edit a code monitor. */
export type MonitorEditInput = {
  /** The id of the monitor. */
  id: Scalars["ID"]["input"];
  /** The desired state after the udpate. */
  update: MonitorInput;
};

/** The input required to edit a Slack webhook action. */
export type MonitorEditSlackWebhookInput = {
  /**
   * The id of a Slack webhook action. If unset, this will
   * be treated as a new Slack webhook action and be created
   * rather than updated.
   */
  id?: InputMaybe<Scalars["ID"]["input"]>;
  /** The desired state after the update. */
  update: MonitorSlackWebhookInput;
};

/** The input required to edit a trigger. */
export type MonitorEditTriggerInput = {
  /** The id of the Trigger. */
  id: Scalars["ID"]["input"];
  /** The desired state after the udpate. */
  update: MonitorTriggerInput;
};

/** The input required to edit a webhook action. */
export type MonitorEditWebhookInput = {
  /**
   * The id of a webhook action. If unset, this will
   * be treated as a new webhook action and be created
   * rather than updated.
   */
  id?: InputMaybe<Scalars["ID"]["input"]>;
  /** The desired state after the update. */
  update: MonitorWebhookInput;
};

/** The input required to create an email action. */
export type MonitorEmailInput = {
  /** Whether the email action is enabled or not. */
  enabled: Scalars["Boolean"]["input"];
  /** Use header to automatically approve the message in a read-only or moderated mailing list. */
  header: Scalars["String"]["input"];
  /** Whether to include the result contents in the email message */
  includeResults: Scalars["Boolean"]["input"];
  /** The priority of the email. */
  priority: MonitorEmailPriority;
  /** A list of users or orgs which will receive the email. */
  recipients: Array<Scalars["ID"]["input"]>;
};

/** The priority of an email action. */
export enum MonitorEmailPriority {
  Critical = "CRITICAL",
  Normal = "NORMAL",
}

/** The input required to create a code monitor. */
export type MonitorInput = {
  /** A meaningful description of the code monitor. */
  description: Scalars["String"]["input"];
  /** Whether the code monitor is enabled or not. */
  enabled: Scalars["Boolean"]["input"];
  /**
   * The namespace represents the owner of the code monitor.
   * Owners can either be users or organizations.
   */
  namespace: Scalars["ID"]["input"];
};

/** The input required to create a Slack webhook action. */
export type MonitorSlackWebhookInput = {
  /** Whether the Slack webhook action is enabled or not. */
  enabled: Scalars["Boolean"]["input"];
  /** Whether to include the result contents in Slack notification message. */
  includeResults: Scalars["Boolean"]["input"];
  /** The URL that will receive a payload when the action is triggered. */
  url: Scalars["String"]["input"];
};

/** The input required to create a trigger. */
export type MonitorTriggerInput = {
  /** The query string. */
  query: Scalars["String"]["input"];
};

/** The input required to create a webhook action. */
export type MonitorWebhookInput = {
  /** Whether the webhook action is enabled or not. */
  enabled: Scalars["Boolean"]["input"];
  /** Whether to include the result contents in webhook payload. */
  includeResults: Scalars["Boolean"]["input"];
  /** The URL that will receive a payload when the action is triggered. */
  url: Scalars["String"]["input"];
};

/** An enum to describe the reasons why search aggregations are not available */
export enum NotAvailableReasonType {
  InvalidAggregationModeForQuery = "INVALID_AGGREGATION_MODE_FOR_QUERY",
  InvalidQuery = "INVALID_QUERY",
  OtherError = "OTHER_ERROR",
  TimeoutExtensionAvailable = "TIMEOUT_EXTENSION_AVAILABLE",
  TimeoutNoExtensionAvailable = "TIMEOUT_NO_EXTENSION_AVAILABLE",
}

/** The severity level of a notification. */
export enum NotificationSeverity {
  /** Danger notification that requires immediate attention. */
  Danger = "DANGER",
  /** Informational notification. */
  Info = "INFO",
  /** Success notification. */
  Success = "SUCCESS",
  /** Warning notification that may require attention. */
  Warning = "WARNING",
}

/** Reviewers of one changeset to nudge. */
export type NudgeChangeRequestReviewersInput = {
  /** The changeset whose reviewers to nudge. */
  changeRequest: Scalars["ID"]["input"];
  /** The reviewer IDs of the users, from ChangeRequestReviewer.reviewerID. */
  reviewers: Array<Scalars["ID"]["input"]>;
};

/** The recipient's possible responses to an invitation to join an organization as a member. */
export enum OrganizationInvitationResponseType {
  /** The invitation was accepted by the recipient. */
  Accept = "ACCEPT",
  /** The invitation was rejected by the recipient. */
  Reject = "REJECT",
}

/** Input for the createOutboundWebhook mutation. */
export type OutboundWebhookCreateInput = {
  /**
   * The event types the outbound webhook will receive.
   *
   * At least one event type must be provided.
   */
  eventTypes: Array<OutboundWebhookScopedEventTypeInput>;
  /** The secret shared with the outbound webhook. */
  secret: Scalars["String"]["input"];
  /** The outbound webhook URL. */
  url: Scalars["String"]["input"];
};

/** Event type input for the outbound webhook mutations. */
export type OutboundWebhookScopedEventTypeInput = {
  /**
   * The event type, which must match a key returned from
   * outboundWebhookEventTypes.
   */
  eventType: Scalars["String"]["input"];
  /**
   * An optional scope for the event type.
   *
   * Currently unused.
   */
  scope?: InputMaybe<Scalars["String"]["input"]>;
};

/** Input for the updateOutboundWebhook mutation. */
export type OutboundWebhookUpdateInput = {
  /**
   * The event types the outbound webhook will receive. This list replaces the
   * event types previously registered on the webhook.
   *
   * At least one event type must be provided.
   */
  eventTypes: Array<OutboundWebhookScopedEventTypeInput>;
  /** The outbound webhook URL. */
  url: Scalars["String"]["input"];
};

/** The only way we can recognize ownership at this point is through CODEOWNERS file entry. */
export enum OwnershipReasonType {
  CodeownersFileEntry = "CODEOWNERS_FILE_ENTRY",
}

/** Input for configuring password policy settings in site configuration. */
export type PasswordPolicyConfigurationInput = {
  /** Whether password complexity requirements are enabled. */
  enabled: Scalars["Boolean"]["input"];
  /** Minimum password length required. */
  minPasswordLength: Scalars["Int"]["input"];
  /** Number of special characters required in passwords. */
  numberOfSpecialCharacters: Scalars["Int"]["input"];
  /** Whether at least one number is required. */
  requireAtLeastOneNumber: Scalars["Boolean"]["input"];
  /** Whether mixed case (upper and lower) is required. */
  requireUpperandLowerCase: Scalars["Boolean"]["input"];
};

/**
 * A namespace represents a distinct context within which permission policies
 * are defined and enforced.
 */
export enum PermissionNamespace {
  /** Permissions related to access token management and auth validation. */
  AccessTokens = "ACCESS_TOKENS",
  /** Permissions related to advanced site configuration management. */
  AdvancedConfig = "ADVANCED_CONFIG",
  /**
   * Permissions related to automations: viewing every automation and its runs,
   * and managing automations.
   */
  Automations = "AUTOMATIONS",
  /** This represents the Batch Changes namespace. */
  BatchChanges = "BATCH_CHANGES",
  /**
   * Administering every user's agentic batch change threads: listing and
   * opening them.
   */
  BatchChangeAgentAdministration = "BATCH_CHANGE_AGENT_ADMINISTRATION",
  /** This represents the Cody namespace. */
  Cody = "CODY",
  /**
   * Permissions related to compendia: reading them, and writing them (creating
   * them, requesting new editions and diagrams, and leaving notes).
   */
  Compendia = "COMPENDIA",
  /** Permissions related to connectors (MCP servers) that users add for their own agents. */
  Connectors = "CONNECTORS",
  /** Permissions related to deep search functionality. */
  DeepSearch = "DEEP_SEARCH",
  /** Permissions related to entitlement management. */
  Entitlements = "ENTITLEMENTS",
  /** Permissions related to managing global executor secrets. */
  ExecutorSecrets = "EXECUTOR_SECRETS",
  /** Permissions related to exported telemetry. */
  ExportedTelemetry = "EXPORTED_TELEMETRY",
  /** Permissions related to external services and code host management. */
  ExternalServices = "EXTERNAL_SERVICES",
  /** Permissions related to managing IdP clients. */
  IdpClients = "IDP_CLIENTS",
  /** Permissions related to inference provider and routing configuration. */
  InferenceConfiguration = "INFERENCE_CONFIGURATION",
  /** Permissions related to managing integrations (Slack, webhooks, etc.). */
  IntegrationManagement = "INTEGRATION_MANAGEMENT",
  /** Permissions related to the prompts and saved searches library. */
  Library = "LIBRARY",
  /** Permissions related to MCP (Model Context Protocol) access. */
  Mcp = "MCP",
  /** Permissions related to platform notifications and email delivery (admin notifications and test emails). */
  Notifications = "NOTIFICATIONS",
  /** Permissions related to observability and debugging (outbound requests, slow requests, gitserver/zoekt info, background jobs, and observability test alerts). */
  Observability = "OBSERVABILITY",
  /** Permissions related to out-of-band database migrations. */
  OobMigrations = "OOB_MIGRATIONS",
  /**
   * Code ownership namespace used for permitting to assign ownership
   * within Sourcegraph.
   */
  Ownership = "OWNERSHIP",
  /** Permissions related to repository management. */
  RepoManagement = "REPO_MANAGEMENT",
  /**
   * Repo Metadata namespace used for permitting to edit repository
   * key-value pair metadata.
   */
  RepoMetadata = "REPO_METADATA",
  /** Permissions related to managing repository permissions. */
  RepoPermissions = "REPO_PERMISSIONS",
  /** Permissions related to SCIP index management. */
  Scip = "SCIP",
  /** Permissions related to managing global search contexts. */
  SearchContexts = "SEARCH_CONTEXTS",
  /**
   * Permissions related to signal providers: managing providers, signal types,
   * and provider actions, and pushing signals through the API.
   */
  SignalProviders = "SIGNAL_PROVIDERS",
  /** Permissions related to user credentials. */
  UserCredentials = "USER_CREDENTIALS",
  /** Permissions related to user external accounts. */
  UserExternalAccounts = "USER_EXTERNAL_ACCOUNTS",
  /** Permissions related to user management. */
  UserManagement = "USER_MANAGEMENT",
  /** Permissions related to workspace repo administration. */
  WorkspaceRepositories = "WORKSPACE_REPOSITORIES",
}

/**
 * PermissionSource indicates where a permission originated from.
 *
 * SYNC: The permission was synced from the code host by a user- or repo-centric permission sync.
 * API: The permission was set explicitly via the GraphQL API.
 */
export enum PermissionSource {
  Api = "API",
  Sync = "SYNC",
}

/** A path or query parameter of a code host API request. */
export type PermissionsSyncCodeHostRequestParameterInput = {
  /** The parameter's name. */
  name: Scalars["String"]["input"];
  /** The parameter's value. */
  value: Scalars["String"]["input"];
};

/** Permission sync job priority. */
export enum PermissionsSyncJobPriority {
  High = "HIGH",
  Low = "LOW",
  Medium = "MEDIUM",
}

/** State types of permission sync jobs. */
export enum PermissionsSyncJobReason {
  ReasonExternalAccountAdded = "REASON_EXTERNAL_ACCOUNT_ADDED",
  ReasonExternalAccountDeleted = "REASON_EXTERNAL_ACCOUNT_DELETED",
  ReasonGithubOrgMemberAddedEvent = "REASON_GITHUB_ORG_MEMBER_ADDED_EVENT",
  ReasonGithubOrgMemberRemovedEvent = "REASON_GITHUB_ORG_MEMBER_REMOVED_EVENT",
  ReasonGithubRepoEvent = "REASON_GITHUB_REPO_EVENT",
  ReasonGithubRepoMadePrivateEvent = "REASON_GITHUB_REPO_MADE_PRIVATE_EVENT",
  ReasonGithubTeamAddedToRepoEvent = "REASON_GITHUB_TEAM_ADDED_TO_REPO_EVENT",
  ReasonGithubTeamRemovedFromRepoEvent = "REASON_GITHUB_TEAM_REMOVED_FROM_REPO_EVENT",
  ReasonGithubUserAddedEvent = "REASON_GITHUB_USER_ADDED_EVENT",
  ReasonGithubUserEvent = "REASON_GITHUB_USER_EVENT",
  ReasonGithubUserMembershipAddedEvent = "REASON_GITHUB_USER_MEMBERSHIP_ADDED_EVENT",
  ReasonGithubUserMembershipRemovedEvent = "REASON_GITHUB_USER_MEMBERSHIP_REMOVED_EVENT",
  ReasonGithubUserRemovedEvent = "REASON_GITHUB_USER_REMOVED_EVENT",
  ReasonGitlabGroupMemberAddedEvent = "REASON_GITLAB_GROUP_MEMBER_ADDED_EVENT",
  ReasonGitlabGroupMemberRemovedEvent = "REASON_GITLAB_GROUP_MEMBER_REMOVED_EVENT",
  ReasonGitlabGroupMemberUpdatedEvent = "REASON_GITLAB_GROUP_MEMBER_UPDATED_EVENT",
  ReasonGitlabProjectMemberAddedEvent = "REASON_GITLAB_PROJECT_MEMBER_ADDED_EVENT",
  ReasonGitlabProjectMemberRemovedEvent = "REASON_GITLAB_PROJECT_MEMBER_REMOVED_EVENT",
  ReasonGitlabProjectMemberUpdatedEvent = "REASON_GITLAB_PROJECT_MEMBER_UPDATED_EVENT",
  ReasonGitlabProjectTransferredEvent = "REASON_GITLAB_PROJECT_TRANSFERRED_EVENT",
  ReasonGitlabProjectVisibilityChangedEvent = "REASON_GITLAB_PROJECT_VISIBILITY_CHANGED_EVENT",
  ReasonGitlabUserBlockedEvent = "REASON_GITLAB_USER_BLOCKED_EVENT",
  ReasonGitlabUserDestroyedEvent = "REASON_GITLAB_USER_DESTROYED_EVENT",
  ReasonManualRepoSync = "REASON_MANUAL_REPO_SYNC",
  ReasonManualUserSync = "REASON_MANUAL_USER_SYNC",
  ReasonRepoNoPerms = "REASON_REPO_NO_PERMS",
  ReasonRepoOutdatedPerms = "REASON_REPO_OUTDATED_PERMS",
  ReasonRepoUpdatedFromCodeHost = "REASON_REPO_UPDATED_FROM_CODE_HOST",
  ReasonUserAcceptedOrgInvite = "REASON_USER_ACCEPTED_ORG_INVITE",
  ReasonUserAdded = "REASON_USER_ADDED",
  ReasonUserAddedToOrg = "REASON_USER_ADDED_TO_ORG",
  ReasonUserEmailRemoved = "REASON_USER_EMAIL_REMOVED",
  ReasonUserEmailVerified = "REASON_USER_EMAIL_VERIFIED",
  ReasonUserNoPerms = "REASON_USER_NO_PERMS",
  ReasonUserOutdatedPerms = "REASON_USER_OUTDATED_PERMS",
  ReasonUserRemovedFromOrg = "REASON_USER_REMOVED_FROM_ORG",
}

/** Sync reason groups of permission sync jobs. */
export enum PermissionsSyncJobReasonGroup {
  Manual = "MANUAL",
  Schedule = "SCHEDULE",
  Sourcegraph = "SOURCEGRAPH",
  Unknown = "UNKNOWN",
  Webhook = "WEBHOOK",
}

/** State types of permissions sync jobs. */
export enum PermissionsSyncJobState {
  Canceled = "CANCELED",
  Completed = "COMPLETED",
  Errored = "ERRORED",
  Failed = "FAILED",
  Processing = "PROCESSING",
  Queued = "QUEUED",
}

/** Type of search for permissions sync jobs: user or repository. */
export enum PermissionsSyncJobsSearchType {
  Repository = "REPOSITORY",
  User = "USER",
}

/** The configured user attribute used to map permissions. */
export enum PermissionsUserMappingBindId {
  Email = "EMAIL",
  Username = "USERNAME",
}

/** Options for a pie chart */
export type PieChartOptionsInput = {
  /**
   * The threshold for which groups fall into the "other category". Only categories with a percentage greater than
   * this value will be separately rendered.
   */
  otherThreshold: Scalars["Float"]["input"];
  /** The title for the pie chart. */
  title: Scalars["String"]["input"];
};

/** Input for a pie chart search insight */
export type PieChartSearchInsightInput = {
  /** The dashboard IDs to associate this insight with once created. */
  dashboards?: InputMaybe<Array<Scalars["ID"]["input"]>>;
  /** Options for this pie chart. */
  presentationOptions: PieChartOptionsInput;
  /** The query string. */
  query: Scalars["String"]["input"];
  /** The scope of repositories. */
  repositoryScope: RepositoryScopeInput;
};

/**
 * Analogous to Position but as an input type.
 *
 * EXPERIMENTAL: This type may make backwards-incompatible changes in the future.
 */
export type PositionInput = {
  /** Zero-based UTF-16 code unit offset from preceding newline (\n or \r\n) character. */
  character: Scalars["Int"]["input"];
  /** Zero-based count of newline (\n or \r\n) characters before this position. */
  line: Scalars["Int"]["input"];
};

/**
 * The source of a PreciseIndex record, indicating whether it originated from
 * a user upload or from an auto-indexing job.
 */
export enum PreciseIndexSource {
  AutoIndex = "AUTO_INDEX",
  Upload = "UPLOAD",
}

/**
 * Possible states for PreciseIndexes.
 *
 * This type would more accurately be called "CodeGraphIndexJobState"
 * as it covers both precise and syntactic indexing.
 *
 * See https://sourcegraph.com/docs/code-search/code-navigation/auto_indexing#lifecycle-of-an-indexing-job
 * and https://sourcegraph.com/docs/code-search/code-navigation/explanations/uploads#lifecycle-of-an-upload
 * for details about state transitions.
 */
export enum PreciseIndexState {
  Completed = "COMPLETED",
  Deleted = "DELETED",
  Deleting = "DELETING",
  Indexing = "INDEXING",
  IndexingCompleted = "INDEXING_COMPLETED",
  IndexingErrored = "INDEXING_ERRORED",
  Processing = "PROCESSING",
  ProcessingErrored = "PROCESSING_ERRORED",
  QueuedForIndexing = "QUEUED_FOR_INDEXING",
  QueuedForProcessing = "QUEUED_FOR_PROCESSING",
  Superseded = "SUPERSEDED",
  UploadingIndex = "UPLOADING_INDEX",
  /**
   * The index was processed and is being written into the new code intelligence store.
   * It becomes COMPLETED, and is used for code navigation, once it is written.
   */
  Writing = "WRITING",
}

/** The input that describes a prompt template to create. */
export type PromptInput = {
  /** Whether the prompt should be automatically executed in one click. */
  autoSubmit: Scalars["Boolean"]["input"];
  /** The prompt template definition. */
  definitionText: Scalars["String"]["input"];
  /** The description of the prompt. */
  description: Scalars["String"]["input"];
  /** Whether the prompt is a draft. */
  draft: Scalars["Boolean"]["input"];
  /** Whether to execute prompt as chat, edit or insert command. */
  mode: PromptMode;
  /** The name of the prompt. */
  name: Scalars["String"]["input"];
  /** The owner of the prompt, either a user or organization. */
  owner: Scalars["ID"]["input"];
  /** Whether the prompt is recommended. */
  recommended?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** The tags for the prompt. */
  tags?: InputMaybe<Array<Scalars["ID"]["input"]>>;
  /** The visibility state for the prompt. */
  visibility: PromptVisibility;
};

/** The mode in which to execute a prompt. */
export enum PromptMode {
  /** Execute the prompt in chat mode. */
  Chat = "CHAT",
  /** Execute the prompt in edit mode. */
  Edit = "EDIT",
  /** Execute the prompt in insert mode. */
  Insert = "INSERT",
}

/** The input that describes a prompt tag to create. */
export type PromptTagCreateInput = {
  /** The name of the prompt tag. */
  name: Scalars["String"]["input"];
};

/** The input that describes a prompt tag to update. */
export type PromptTagUpdateInput = {
  /** The name of the prompt tag. */
  name: Scalars["String"]["input"];
};

/** The ways that a list of prompt tags can be ordered. */
export enum PromptTagsOrderBy {
  PromptTagName = "PROMPT_TAG_NAME",
}

/** The input that describes an edit to a prompt template. */
export type PromptUpdateInput = {
  /** Whether the prompt should be automatically executed in one click. */
  autoSubmit: Scalars["Boolean"]["input"];
  /** The prompt template definition. */
  definitionText: Scalars["String"]["input"];
  /** The description of the prompt. */
  description: Scalars["String"]["input"];
  /** Whether the prompt is a draft. */
  draft: Scalars["Boolean"]["input"];
  /** Whether to execute prompt as chat, edit or insert command. */
  mode: PromptMode;
  /** The name of the prompt. */
  name: Scalars["String"]["input"];
  /** Whether the prompt is recommended. */
  recommended?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** The new tags delete and override any existing tags. */
  tags?: InputMaybe<Array<Scalars["ID"]["input"]>>;
};

/** The visibility states for a prompt. */
export enum PromptVisibility {
  /** The prompt is visible to all users on the instance. */
  Public = "PUBLIC",
  /**
   * The prompt is visible only to the owner organization's members (if the owner is an organization)
   * or the owner user (if the owner is a user).
   */
  Secret = "SECRET",
}

/** The ways that a list of prompts can be ordered. */
export enum PromptsOrderBy {
  PromptNameWithOwner = "PROMPT_NAME_WITH_OWNER",
  PromptRecommended = "PROMPT_RECOMMENDED",
  PromptRelevance = "PROMPT_RELEVANCE",
  PromptUpdatedAt = "PROMPT_UPDATED_AT",
}

/** Input for directly publishing selected Agentic Batch Changes workspaces. */
export type PublishBatchChangeAgentWorkspacesInput = {
  /** The agent whose current materialized batch spec should be published. */
  agentID: Scalars["ID"]["input"];
  /** The batch spec visible when the user initiated the action. */
  expectedBatchSpecID: Scalars["ID"]["input"];
  /** Selected workspaces belonging to expectedBatchSpecID. */
  includedWorkspaceIDs: Array<Scalars["ID"]["input"]>;
  /** Whether to publish ready or draft changesets, or push branches only. */
  mode: BatchChangeAgentPublicationMode;
  /**
   * A client-generated UUID retained when retrying an uncertain request.
   * Replaying it with identical input returns the original result, including
   * per-workspace rejections such as PUBLICATION_PENDING. A new user-initiated
   * attempt must use a new UUID.
   */
  requestID: Scalars["String"]["input"];
};

/** Identifier for a quota-limited feature. */
export enum QuotaSku {
  BatchChangeAgentMessages = "BATCH_CHANGE_AGENT_MESSAGES",
  DeepSearch = "DEEP_SEARCH",
}

/**
 * A range inside a particular blob, describing a usage of a symbol,
 * which can be used to locate other usages of the same symbol.
 *
 * The range must be an *exact match*.
 *
 * In general, a single range may correspond to multiple symbols.
 * A caller can further drill down on a specific symbol using SymbolComparator.
 *
 * EXPERIMENTAL: This type may make backwards-incompatible changes in the future.
 */
export type RangeInput = {
  /** End position of the range (exclusive) */
  end: PositionInput;
  /** The path containing the initial usage for the symbol. */
  path: Scalars["String"]["input"];
  /** The repository containing the initial usage for a symbol. */
  repository: Scalars["String"]["input"];
  /**
   * The revision containing the initial usage for the symbol.
   *
   * Defaults to HEAD of the default branch if not specified.
   */
  revision?: InputMaybe<Scalars["String"]["input"]>;
  /** Start position of the range (inclusive) */
  start: PositionInput;
};

/** Review requests to remove from one changeset. */
export type RemoveChangeRequestReviewRequestsInput = {
  /** The changeset to remove review requests from. */
  changeRequest: Scalars["ID"]["input"];
  /**
   * The reviewer IDs of the reviewers, from ChangeRequestReviewer.reviewerID
   * and CodeHostTeam.reviewerID.
   */
  reviewers: Array<Scalars["ID"]["input"]>;
};

/** Input object for adding insight view to dashboard. */
export type RemoveInsightViewFromDashboardInput = {
  /** ID of the dashboard. */
  dashboardId: Scalars["ID"]["input"];
  /** ID of the insight view to remove from the dashboard */
  insightViewId: Scalars["ID"]["input"];
};

/** A request to reopen one closed changeset. */
export type ReopenChangeRequestInput = {
  /** The changeset to reopen. */
  changeRequest: Scalars["ID"]["input"];
};

/** Input for replying to a change request review thread. */
export type ReplyToChangeRequestReviewThreadInput = {
  /** The comment as code-host markup. */
  body: Scalars["String"]["input"];
  /**
   * A key the client generates for the comment, such as a UUID, and sends again
   * when it retries. A retry with the same key returns the comment stored first,
   * even if its body differs, instead of storing it again.
   */
  idempotencyKey?: InputMaybe<Scalars["String"]["input"]>;
  /** The thread to reply to. */
  thread: Scalars["ID"]["input"];
};

/** Granularity of an activity graph data point. */
export enum RepoActivityGraphGranularity {
  Day = "DAY",
  Month = "MONTH",
}

/** A presence report for one browser session of a page. */
export type ReportPresenceInput = {
  /**
   * Whether the session is looking at the page. False removes the session
   * immediately.
   */
  active: Scalars["Boolean"]["input"];
  /**
   * What the session is doing besides looking, from the activities its scope
   * allows, such as "reviewing" or "typing" on change requests. Only an active
   * session does anything.
   */
  activities?: Array<Scalars["String"]["input"]>;
  /**
   * The page, as "<scope>:<id>", such as "changerequests:<change request ID>"
   * or "agenticbatchchanges:<agent ID>". Each scope checks that the viewer may
   * see the page.
   */
  key: Scalars["String"]["input"];
  /**
   * A client-generated identifier of the browser session, such as one per tab,
   * so that a user stays present while any of their sessions is active. At
   * most 64 characters.
   */
  session: Scalars["String"]["input"];
};

/** The order of repositoriesWithSkippedFiles. */
export enum RepositoriesWithSkippedFilesOrderBy {
  /** Order by repository name, ignoring case. */
  RepositoryName = "REPOSITORY_NAME",
  /** Order by the number of files the index skipped. */
  SkippedFiles = "SKIPPED_FILES",
}

/** The reason Sourcegraph did not calculate commit discovery duration. */
export enum RepositoryFetchJobDiscoveryRejectionReason {
  /** The operation was a clone or reclone. */
  CloneOrReclone = "CLONE_OR_RECLONE",
  /** The discovered commit date was not after the previous tip. */
  CommitDateNotAfterPreviousTip = "COMMIT_DATE_NOT_AFTER_PREVIOUS_TIP",
  /** The discovered commit date was not before the fetch. */
  CommitDateNotBeforeFetch = "COMMIT_DATE_NOT_BEFORE_FETCH",
  /** The discovered commit was not after the previous fetch. */
  CommitNotAfterPreviousFetch = "COMMIT_NOT_AFTER_PREVIOUS_FETCH",
  /** The current default-branch tip was unavailable. */
  CurrentDefaultBranchTipMissing = "CURRENT_DEFAULT_BRANCH_TIP_MISSING",
  /** The default-branch tip did not change. */
  DefaultBranchUnchanged = "DEFAULT_BRANCH_UNCHANGED",
  /** The fetch failed. */
  FetchFailed = "FETCH_FAILED",
  /** The fetch was not a background fetch. */
  NotBackgroundFetch = "NOT_BACKGROUND_FETCH",
  /** No refs changed. */
  NoRefChange = "NO_REF_CHANGE",
  /** The previous default-branch tip was unavailable. */
  PreviousDefaultBranchTipMissing = "PREVIOUS_DEFAULT_BRANCH_TIP_MISSING",
}

/** The Git operation performed by a repository fetch job. */
export enum RepositoryFetchJobOperation {
  /** The job created a clone. */
  Clone = "CLONE",
  /** The job fetched an existing clone. */
  Fetch = "FETCH",
  /** The job replaced an existing clone. */
  Reclone = "RECLONE",
}

/** The event that scheduled a repository fetch job. */
export enum RepositoryFetchJobReason {
  /** An API call requested the fetch. */
  Api = "API",
  /** Repository corruption recovery requested the fetch. */
  Corruption = "CORRUPTION",
  /** Revision resolution requested the fetch. */
  EnsureRevision = "ENSURE_REVISION",
  /** A repository page view requested the fetch. */
  PageView = "PAGE_VIEW",
  /** Repository discovery requested the fetch. */
  RepositoryDiscovery = "REPOSITORY_DISCOVERY",
  /** A background schedule requested the fetch. */
  Schedule = "SCHEDULE",
  /** The stored reason is not recognized by this Sourcegraph version. */
  Unknown = "UNKNOWN",
  /** A code-host webhook requested the fetch. */
  Webhook = "WEBHOOK",
}

/** The state of a repository fetch job. */
export enum RepositoryFetchJobState {
  /** The job was canceled. */
  Canceled = "CANCELED",
  /** The worker encountered an error and may retry the job. */
  Errored = "ERRORED",
  /** The job failed. */
  Failed = "FAILED",
  /** The job is running. */
  Processing = "PROCESSING",
  /** The job is waiting to start. */
  Queued = "QUEUED",
  /** The job completed successfully. */
  Succeeded = "SUCCEEDED",
}

/** RepositoryOrderBy enumerates the ways a repositories list can be ordered. */
export enum RepositoryOrderBy {
  /** Order by the last time the repository content changed (most recent activity first by default). */
  LastChanged = "LAST_CHANGED",
  /** deprecated (use the equivalent REPOSITORY_CREATED_AT) */
  RepositoryCreatedAt = "REPOSITORY_CREATED_AT",
  RepositoryName = "REPOSITORY_NAME",
  RepoCreatedAt = "REPO_CREATED_AT",
  Size = "SIZE",
  /** Order by the repository's star count (from the code host). */
  Stars = "STARS",
}

/** Different repository permission levels. */
export enum RepositoryPermission {
  Read = "READ",
}

/** Input type for repository permission specification - either a specific repository or unrestricted access. */
export type RepositoryPermissionInput = {
  /** The repository ID to grant permission for. Mutually exclusive with wildcard. */
  repository?: InputMaybe<Scalars["ID"]["input"]>;
  /** Whether to grant unrestricted access to all repositories. Mutually exclusive with repository. */
  wildcard?: InputMaybe<Scalars["Boolean"]["input"]>;
};

/** A custom repository scope for an insight data series. */
export type RepositoryScopeInput = {
  /** The list of repositories included in this scope. */
  repositories: Array<Scalars["String"]["input"]>;
  /** A search query to select repositories for this scope. */
  repositoryCriteria?: InputMaybe<Scalars["String"]["input"]>;
};

/** Represents a repository from a specific code hosting provider. */
export type RepositorySpecInput = {
  /** The code host kind for this repository. */
  kind: WorkspaceCodeHostKind;
  /**
   * The repository name in provider-specific format:
   * - GitHub: "owner/repo"
   * - GitLab: "group/project"
   * - Bitbucket Cloud: "workspace/repository" or "workspace/project/repository"
   */
  name: Scalars["String"]["input"];
};

/** The status of the most recent persisted text search indexing attempt. */
export enum RepositoryTextSearchIndexLastIndexStatus {
  Failure = "FAILURE",
  Success = "SUCCESS",
}

/**
 * All possible types of currently supported repositories, even though they may be stored
 * as a git repository on disk.
 */
export enum RepositoryType {
  GitRepository = "GIT_REPOSITORY",
  PerforceDepot = "PERFORCE_DEPOT",
}

/** A request for reviews of one changeset. */
export type RequestChangeRequestReviewsInput = {
  /** The changeset to request reviews of. */
  changeRequest: Scalars["ID"]["input"];
  /** The reviewer IDs of the reviewers, from ChangeRequest.reviewerCandidates. */
  reviewers: Array<Scalars["ID"]["input"]>;
};

/** A request for one more diagram of a compendium. */
export type RequestCompendiumDiagramInput = {
  /** The compendium. */
  compendium: Scalars["ID"]["input"];
  /** What the diagram should show, e.g. "the request lifecycle". */
  request: Scalars["String"]["input"];
};

/** Input for retryBatchChangeAgentThreadMessage. */
export type RetryBatchChangeAgentThreadMessageInput = {
  /**
   * The ID of the failed or cancelled message to retry. Must be the latest
   * message of its thread.
   */
  messageID: Scalars["ID"]["input"];
};

/** Which chapters of a compendium to rewrite. */
export type ReviseCompendiumInput = {
  /**
   * The ids of the chapters to rewrite. Omitted or null: the chapters the
   * last freshness check found stale, and every chapter that cites code the
   * check saw change.
   */
  chapters?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /** The compendium. */
  id: Scalars["ID"]["input"];
};

/** Input for revokeBatchChangeAgentCollaborator. */
export type RevokeBatchChangeAgentCollaboratorInput = {
  /** The ID of the collaborator grant to revoke. */
  grantID: Scalars["ID"]["input"];
  /** The ID of the agent. */
  id: Scalars["ID"]["input"];
};

/** Input for rotateBatchChangeAgentReadToken. */
export type RotateBatchChangeAgentReadTokenInput = {
  /** The ID of the agent whose read token is being regenerated. */
  id: Scalars["ID"]["input"];
};

/** Input for directly running selected Agentic Batch Changes workspaces. */
export type RunBatchChangeAgentWorkspacesInput = {
  /** The agent whose current materialized batch spec should run. */
  agentID: Scalars["ID"]["input"];
  /** Workspaces not to run, even when they match the filter or are included. */
  excludedWorkspaceIDs?: InputMaybe<Array<Scalars["ID"]["input"]>>;
  /** The batch spec visible when the user initiated the action. */
  expectedBatchSpecID: Scalars["ID"]["input"];
  /**
   * Every workspace of expectedBatchSpecID that the workspace list shows for
   * this filter, resolved when the action runs. An empty filter matches every
   * workspace.
   */
  filter?: InputMaybe<BatchChangeAgentWorkspaceFilterInput>;
  /**
   * Workspaces of expectedBatchSpecID to run in addition to the filter's
   * matches.
   */
  includedWorkspaceIDs?: InputMaybe<Array<Scalars["ID"]["input"]>>;
  /**
   * A client-generated UUID retained when retrying an uncertain request.
   * Replaying it with identical input returns the original result, including
   * per-workspace rejections such as RETRY_FAILED. A new user-initiated
   * attempt must use a new UUID.
   */
  requestID: Scalars["String"]["input"];
};

/** The kind of declaration change. */
export enum ScipDiffChangeKind {
  /** A new declaration. */
  Added = "ADDED",
  /** A declaration with edited source. */
  Modified = "MODIFIED",
  /** A declaration moved between files, possibly with edits. */
  Moved = "MOVED",
  /** A deleted declaration. */
  Removed = "REMOVED",
  /** A declaration renamed, possibly with other edits. */
  Renamed = "RENAMED",
}

/** One side of a SCIP diff. */
export enum ScipDiffSide {
  /** The destination snapshot. */
  After = "AFTER",
  /** The original snapshot. */
  Before = "BEFORE",
}

/** SMTP authentication methods. */
export enum SmtpAuthenticationMethod {
  /** CRAM-MD5 authentication. */
  CramMd5 = "CRAM_MD5",
  /** No authentication. */
  None = "NONE",
  /** PLAIN authentication. */
  Plain = "PLAIN",
}

/** SMTP server configuration. */
export type SmtpConfigInput = {
  /** Additional headers to include on SMTP messages. */
  additionalHeaders?: InputMaybe<Array<SmtpHeaderInput>>;
  /** The authentication method to use. */
  authentication: SmtpAuthenticationMethod;
  /** The domain to use for the HELO command. */
  domain?: InputMaybe<Scalars["String"]["input"]>;
  /** The SMTP server hostname. */
  host: Scalars["String"]["input"];
  /** If true, skip TLS certificate verification (not recommended for production). */
  noVerifyTLS?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** The password for authentication (required if authentication is not "none"). */
  password?: InputMaybe<Scalars["String"]["input"]>;
  /** The SMTP server port. */
  port: Scalars["Int"]["input"];
  /** The username for authentication (required if authentication is not "none"). */
  username?: InputMaybe<Scalars["String"]["input"]>;
};

/** Input for configuring SMTP settings in the site configuration. */
export type SmtpConfigurationInput = {
  /** The email address to use as the sender. If null or empty, the address is removed. */
  address?: InputMaybe<Scalars["String"]["input"]>;
  /** The name to use as the sender. If null or empty, defaults to "Sourcegraph". */
  senderName?: InputMaybe<Scalars["String"]["input"]>;
  /** SMTP server configuration. If null, SMTP configuration is removed. */
  smtp?: InputMaybe<SmtpConfigInput>;
};

/** An additional header to include on SMTP messages. */
export type SmtpHeaderInput = {
  /** The header key (e.g., "X-Custom-Header"). */
  key: Scalars["String"]["input"];
  /** The header value. */
  value: Scalars["String"]["input"];
};

/** Input for saving a new view on an insight. */
export type SaveInsightAsNewViewInput = {
  /** The dashboard ID to associate this insight with once created. */
  dashboard?: InputMaybe<Scalars["ID"]["input"]>;
  /** The insight view ID we are creating a new view from. */
  insightViewId: Scalars["ID"]["input"];
  /** The options for this line chart. */
  options: LineChartOptionsInput;
  /** The default values for filters and aggregates for this line chart. */
  viewControls?: InputMaybe<InsightViewControlsInput>;
};

/** The input that describes a saved search. */
export type SavedSearchInput = {
  /** A description of the saved search. */
  description: Scalars["String"]["input"];
  /** Whether the saved search is a draft. */
  draft: Scalars["Boolean"]["input"];
  /** The owner of the saved search, either a user or organization. */
  owner: Scalars["ID"]["input"];
  /** The search query. */
  query: Scalars["String"]["input"];
  /** The visibility state for the saved search. */
  visibility: SavedSearchVisibility;
};

/** The input that describes a saved search. */
export type SavedSearchUpdateInput = {
  /** A description of the saved search. */
  description: Scalars["String"]["input"];
  /** Whether the saved search is a draft. */
  draft: Scalars["Boolean"]["input"];
  /** The search query. */
  query: Scalars["String"]["input"];
};

/** The visibility states for a saved search. */
export enum SavedSearchVisibility {
  /** The saved search is visible to all users on the instance. */
  Public = "PUBLIC",
  /**
   * The saved search is visible only to the owner organization's members (if the owner is an organization)
   * or the owner user (if the owner is a user).
   */
  Secret = "SECRET",
}

/** The ways that a list of saved searches can be ordered. */
export enum SavedSearchesOrderBy {
  SavedSearchDescription = "SAVED_SEARCH_DESCRIPTION",
  SavedSearchUpdatedAt = "SAVED_SEARCH_UPDATED_AT",
}

/** Supported aggregation modes for search aggregations */
export enum SearchAggregationMode {
  Author = "AUTHOR",
  CaptureGroup = "CAPTURE_GROUP",
  Path = "PATH",
  Repo = "REPO",
  RepoMetadata = "REPO_METADATA",
}

/** Input for editing an existing search context. */
export type SearchContextEditInput = {
  /** Search context description. */
  description: Scalars["String"]["input"];
  /**
   * Search context name. Not the same as the search context spec. Search context namespace and search context name
   * are used to construct the fully-qualified search context spec.
   * Example mappings from search context spec to search context name: global -> global, @user -> user, @org -> org,
   * @user/ctx1 -> ctx1, @org/ctxs/ctx -> ctxs/ctx.
   */
  name: Scalars["String"]["input"];
  /**
   * Public property controls the visibility of the search context. Public search context is available to
   * any user on the instance. If a public search context contains private repositories, those are filtered out
   * for unauthorized users. Private search contexts are only available to their owners. Private user search context
   * is available only to the user, private org search context is available only to the members of the org, and private
   * instance-level search contexts are available only to users with SEARCH_CONTEXTS#WRITE_GLOBAL permission.
   */
  public: Scalars["Boolean"]["input"];
  /**
   * Sourcegraph search query that defines the search context.
   * e.g. "r:^github\.com/org (rev:bar or rev:HEAD) file:^sub/dir"
   */
  query: Scalars["String"]["input"];
};

/** Input for a new search context. */
export type SearchContextInput = {
  /** Search context description. */
  description: Scalars["String"]["input"];
  /**
   * Search context name. Not the same as the search context spec. Search context namespace and search context name
   * are used to construct the fully-qualified search context spec.
   * Example mappings from search context spec to search context name: global -> global, @user -> user, @org -> org,
   * @user/ctx1 -> ctx1, @org/ctxs/ctx -> ctxs/ctx.
   */
  name: Scalars["String"]["input"];
  /** Namespace of the search context (user or org). If not set, search context is considered instance-level. */
  namespace?: InputMaybe<Scalars["ID"]["input"]>;
  /**
   * Public property controls the visibility of the search context. Public search context is available to
   * any user on the instance. If a public search context contains private repositories, those are filtered out
   * for unauthorized users. Private search contexts are only available to their owners. Private user search context
   * is available only to the user, private org search context is available only to the members of the org, and private
   * instance-level search contexts are available only to users with SEARCH_CONTEXTS#WRITE_GLOBAL permission.
   */
  public: Scalars["Boolean"]["input"];
  /**
   * Sourcegraph search query that defines the search context.
   * e.g. "r:^github\.com/org (rev:bar or rev:HEAD) file:^sub/dir"
   */
  query: Scalars["String"]["input"];
};

/** Input for a set of revisions to be searched within a repository. */
export type SearchContextRepositoryRevisionsInput = {
  /** ID of the repository to be searched. */
  repositoryID: Scalars["ID"]["input"];
  /** Revisions in the repository to be searched. */
  revisions: Array<Scalars["String"]["input"]>;
};

/** SearchContextsOrderBy enumerates the ways a search contexts list can be ordered. */
export enum SearchContextsOrderBy {
  SearchContextSpec = "SEARCH_CONTEXT_SPEC",
  SearchContextUpdatedAt = "SEARCH_CONTEXT_UPDATED_AT",
}

/** Required input to generate a time series for a search insight using live preview. */
export type SearchInsightLivePreviewInput = {
  /** Whether or not to generate the timeseries results from the query capture groups. */
  generatedFromCaptureGroups: Scalars["Boolean"]["input"];
  /** Use this field to specify a compute insight. */
  groupBy?: InputMaybe<GroupByField>;
  /** The desired label for the series. Will be overwritten when series are dynamically generated. */
  label: Scalars["String"]["input"];
  /** The query string. */
  query: Scalars["String"]["input"];
  /** The scope of repositories. */
  repositoryScope: RepositoryScopeInput;
  /** The scope of time. */
  timeScope: TimeScopeInput;
};

/** Required input to generate a live preview for an insight. */
export type SearchInsightPreviewInput = {
  /** The scope of repositories. */
  repositoryScope: RepositoryScopeInput;
  /** The series to generate previews for */
  series: Array<SearchSeriesPreviewInput>;
  /** The scope of time. */
  timeScope: TimeScopeInput;
};

/** The state of a search job. */
export enum SearchJobState {
  /** The search job was canceled. */
  Canceled = "CANCELED",
  /** The search job has completed. */
  Completed = "COMPLETED",
  /** The search job had an error. */
  Errored = "ERRORED",
  /** The search job has failed. */
  Failed = "FAILED",
  /** The search job is being processed. */
  Processing = "PROCESSING",
  /** The search job has been created and is waiting to be processed. */
  Queued = "QUEUED",
}

/** The order by which search jobs are sorted. */
export enum SearchJobsOrderBy {
  /** Sort search jobs by their creation date. */
  CreatedAt = "CREATED_AT",
  /** Sort search jobs by their query. */
  Query = "QUERY",
  /** Sort search jobs by their state. */
  State = "STATE",
}

/** The search pattern type. */
export enum SearchPatternType {
  Codycontext = "codycontext",
  Keyword = "keyword",
  Literal = "literal",
  Lucky = "lucky",
  Nls = "nls",
  Regexp = "regexp",
  Standard = "standard",
  Structural = "structural",
}

/** The output format to emit for a parsed query. */
export enum SearchQueryOutputFormat {
  /** JSON format. */
  Json = "JSON",
  /** Mermaid flowchart format. */
  Mermaid = "MERMAID",
  /** S-expression format. */
  Sexp = "SEXP",
}

/**
 * Represents phases in query parsing. The parse tree corresponds closely to the
 * input query syntax. A subsequent processing phase on the parse tree generates a
 * job tree. The job tree is an internal representation analogous to a database
 * query plan. The job tree discards information about query syntax and corresponds
 * closely to backend services (text search, git commit search, etc.).
 */
export enum SearchQueryOutputPhase {
  JobTree = "JOB_TREE",
  ParseTree = "PARSE_TREE",
}

/** The output format to emit for a parsed query. */
export enum SearchQueryOutputVerbosity {
  /** Basic verbosity outputs nodes and essential fields associated with nodes. */
  Basic = "BASIC",
  /** Maximal verbosity outputs nodes and all information associated with nodes. */
  Maximal = "MAXIMAL",
  /** Minimal verbosity outputs only nodes. */
  Minimal = "MINIMAL",
}

/** Required input to generate a live preview for a series. */
export type SearchSeriesPreviewInput = {
  /** Whether or not to generate the timeseries results from the query capture groups. */
  generatedFromCaptureGroups: Scalars["Boolean"]["input"];
  /** Use this field to specify a compute insight. */
  groupBy?: InputMaybe<GroupByField>;
  /** The desired label for the series. Will be overwritten when series are dynamically generated. */
  label: Scalars["String"]["input"];
  /** The query string. */
  query: Scalars["String"]["input"];
};

/** The version of the search syntax. */
export enum SearchVersion {
  /** Search syntax that defaults to regexp search. */
  V1 = "V1",
  /** Search syntax that defaults to literal-only search. */
  V2 = "V2",
  /** Search syntax that defaults to standard search. */
  V3 = "V3",
}

/** Input for sendBatchChangeAgentQueuedMessageNow. */
export type SendBatchChangeAgentQueuedMessageNowInput = {
  /** The ID of the queued message. */
  id: Scalars["ID"]["input"];
};

/** Input type for series display options. */
export type SeriesDisplayOptionsInput = {
  /** Max number of series to return. */
  limit?: InputMaybe<Scalars["Int"]["input"]>;
  /** Max number of samples to return. */
  numSamples?: InputMaybe<Scalars["Int"]["input"]>;
  /** Sort options for the series. */
  sortOptions?: InputMaybe<SeriesSortOptionsInput>;
};

/** Sort direction for series. */
export enum SeriesSortDirection {
  Asc = "ASC",
  Desc = "DESC",
}

/** Sort mode for series. */
export enum SeriesSortMode {
  DateAdded = "DATE_ADDED",
  Lexicographical = "LEXICOGRAPHICAL",
  ResultCount = "RESULT_COUNT",
}

/** Input type for series sort options. */
export type SeriesSortOptionsInput = {
  /** Sort direction for series. */
  direction: SeriesSortDirection;
  /** Sort mode for series. */
  mode: SeriesSortMode;
};

/** Input for configuring session management settings in site configuration. */
export type SessionConfigurationInput = {
  /** Access token settings. */
  accessTokens: AccessTokensInput;
  /** Maximum idle time before a session expires. If null or empty, idle timeout is disabled. */
  maxSessionIdleDuration?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * How long user login sessions are valid. Format: Go duration string (e.g., "720h", "30m", "60s").
   * Must be at least 1 hour.
   */
  sessionExpiry: Scalars["String"]["input"];
};

/** Input for resolving or reopening a change request discussion. */
export type SetChangeRequestDiscussionResolvedInput = {
  /** The discussion to resolve or reopen. */
  discussion: Scalars["ID"]["input"];
  /** Whether the discussion is resolved. */
  resolved: Scalars["Boolean"]["input"];
};

/** Whether a compendium is kept up to date automatically. */
export type SetCompendiumAutoRefreshInput = {
  /** Whether to keep it up to date automatically. */
  enabled: Scalars["Boolean"]["input"];
  /** The compendium. */
  id: Scalars["ID"]["input"];
};

/** A share name for a compendium's URL. */
export type SetCompendiumSlugInput = {
  /** The compendium. */
  id: Scalars["ID"]["input"];
  /**
   * Lowercase letters, digits and single hyphens, at most 80 characters,
   * unique on the instance. Null or empty clears the slug, so the URL falls
   * back to the public ID, which always works whatever the slug is.
   */
  slug?: InputMaybe<Scalars["String"]["input"]>;
};

/** An edit to a JSON property in a settings JSON object. The JSON property to edit can be nested. */
export type SettingsEdit = {
  /**
   * The key path of the property to update.
   *
   * Inserting into an existing array is not yet supported.
   */
  keyPath: Array<KeyPathSegment>;
  /**
   * The new JSON-encoded value to insert. If the field's value is not set, the property is removed. (This is
   * different from the field's value being the JSON null value.)
   *
   * When the value is a non-primitive type, it must be specified using a GraphQL variable, not an inline literal,
   * or else the GraphQL parser will return an error.
   */
  value?: InputMaybe<Scalars["JSONValue"]["input"]>;
  /**
   * Whether to treat the value as a JSONC-encoded string, which makes it possible to perform an edit that
   * preserves (or adds/removes) comments.
   */
  valueIsJSONCEncodedString?: InputMaybe<Scalars["Boolean"]["input"]>;
};

/**
 * Input for Mutation.settingsMutation, which contains fields that all settings (global, organization, and user
 * settings) mutations need.
 */
export type SettingsMutationGroupInput = {
  /**
   * The ID of the last-known settings known to the client, or null if there is none. This field is used to
   * prevent race conditions when there are concurrent editors.
   */
  lastID?: InputMaybe<Scalars["Int"]["input"]>;
  /** The subject whose settings to mutate (organization, user, etc.). */
  subject: Scalars["ID"]["input"];
};

/** The signals that start an action. */
export type SignalActionFilterInput = {
  /** Conditions on indexed attributes, which all apply. */
  attributes?: InputMaybe<Array<SignalAttributeConditionInput>>;
  /** The names of signal types that the provider brings in. Empty means every type. */
  signalTypes?: InputMaybe<Array<Scalars["String"]["input"]>>;
};

/** Where an action run is. */
export enum SignalActionRunState {
  /** The run started its conversation or agent and notified the owner. */
  Completed = "COMPLETED",
  /** The run failed and will be retried. */
  Errored = "ERRORED",
  /** The run failed for good, and notified the owner. */
  Failed = "FAILED",
  /** The run is starting its conversation or agent, or waiting for the conversation's answer. */
  Processing = "PROCESSING",
  /** The run is waiting for a worker. */
  Queued = "QUEUED",
  /** The match came after the action's daily cap, so it didn't start a run. */
  Skipped = "SKIPPED",
}

/** A comparison of an indexed attribute with a value. */
export type SignalAttributeConditionInput = {
  /** The attribute's key. */
  name: Scalars["String"]["input"];
  /**
   * The comparison: = and != for keywords; also <, <=, > and >= for numbers, times and
   * ordered values, such as severity.
   */
  op: Scalars["String"]["input"];
  /**
   * The value to compare with. A time is RFC 3339, a date such as 2026-01-02, or relative,
   * such as "2 weeks ago".
   */
  value: Scalars["String"]["input"];
};

/** How an indexed attribute's values are compared. */
export enum SignalAttributeKind {
  /** An ordered enumeration, such as low, medium, high and critical. */
  Enum = "ENUM",
  /** Exact strings, or lists of strings. */
  Keyword = "KEYWORD",
  /** Numbers. */
  Number = "NUMBER",
  /** RFC 3339 timestamps. */
  Time = "TIME",
}

/** How a signal's revision reached Sourcegraph. */
export enum SignalOrigin {
  /** A provider pulled it from its upstream source. */
  Pull = "PULL",
  /** It was pushed through the Sourcegraph API. */
  Push = "PUSH",
}

/** What a signal provider action starts. */
export enum SignalProviderActionKind {
  /** A batch change agent, which can change code across repositories. */
  BatchChangeAgent = "BATCH_CHANGE_AGENT",
  /** A Deep Search conversation, which answers the instructions about the signal. */
  DeepSearch = "DEEP_SEARCH",
}

/** Where a provider is in loading its signals. */
export enum SignalProviderState {
  /** The provider is loading its first full snapshot. Its signals don't start actions. */
  Baselining = "BASELINING",
  /** The provider pulls changes as they happen. */
  Live = "LIVE",
  /** The provider hasn't started its first full snapshot. */
  Pending = "PENDING",
  /** The provider is loading a new full snapshot, after its normalizer or what its configuration pulls changed. Its signals don't start actions. */
  Rebaselining = "REBASELINING",
}

/** The state of a provider's pending pull. */
export enum SignalProviderSyncState {
  /** The pull is running. */
  Processing = "PROCESSING",
  /** The pull is waiting for a worker, including to retry after it failed. */
  Queued = "QUEUED",
}

/** How a change to a signal arrived. */
export enum SignalRevisionOperation {
  /** A pushed signal was created. */
  Create = "CREATE",
  /** A pull provider's sync set the signal's full state. */
  Sync = "SYNC",
  /** A pushed signal was updated. */
  Update = "UPDATE",
}

/** How agents and signal pages show a type's signals. */
export type SignalTypeDisplayInput = {
  /** Who to credit for the signals. */
  attribution?: InputMaybe<Scalars["String"]["input"]>;
  /** The attribute shown as a result's badge, such as severity. */
  badge?: InputMaybe<Scalars["String"]["input"]>;
  /** The indexed attributes that clients offer as filters. */
  filters?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /** The attribute that holds the original record's URL. */
  linkAttribute?: InputMaybe<Scalars["String"]["input"]>;
  /** Whether results show the signal's subjects. */
  subjects?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** The attributes shown next to the badge. */
  summary?: InputMaybe<Array<Scalars["String"]["input"]>>;
};

/** An attribute that attribute filters can compare. */
export type SignalTypeIndexedAttributeInput = {
  /** The attribute's key. */
  key: Scalars["String"]["input"];
  /** How the attribute's values are compared. */
  kind: SignalAttributeKind;
  /** The values of an ordered enumeration, lowest first. Required for ENUM. */
  order?: InputMaybe<Array<Scalars["String"]["input"]>>;
};

/** A custom signal type. */
export type SignalTypeInput = {
  /** How agents and signal pages show the type's signals. */
  display?: InputMaybe<SignalTypeDisplayInput>;
  /** The ecosystems that the type's subjects use. */
  ecosystems?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /** The attributes that attribute filters can compare. */
  indexedAttributes?: InputMaybe<Array<SignalTypeIndexedAttributeInput>>;
  /** The type's name: at most 63 lowercase letters, digits and single hyphens, starting with a letter and not ending with a hyphen. It can't be the name of a built-in type. */
  name: Scalars["String"]["input"];
  /** Attributes whose change alone doesn't start actions again. */
  noRetrigger?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /** The JSON Schema of the type's attributes, as JSON. It must describe an object. */
  schema: Scalars["String"]["input"];
};

/** Input for configuring signup and self-service settings in site configuration. */
export type SignupConfigurationInput = {
  /** Whether access requests are enabled for users who cannot sign up. */
  accessRequestEnabled: Scalars["Boolean"]["input"];
  /** Whether users can change their own usernames. */
  enableUsernameChanges: Scalars["Boolean"]["input"];
};

/** SiteUserOrderBy enumerates the ways a users list can be ordered. */
export enum SiteUserOrderBy {
  /** When the user first became active in the current calendar month (UTC). */
  ActiveThisMonth = "ACTIVE_THIS_MONTH",
  /** The datetime when user was added to the system. */
  CreatedAt = "CREATED_AT",
  /** The datetime when user was soft deleted. */
  DeletedAt = "DELETED_AT",
  /** When the user was first denied a seat in the current calendar month (UTC). */
  DeniedThisMonth = "DENIED_THIS_MONTH",
  /** User's primary email. */
  Email = "EMAIL",
  /** The total number of user's event_logs. */
  EventsCount = "EVENTS_COUNT",
  /** The last event_log datetime. */
  LastActiveAt = "LAST_ACTIVE_AT",
  Username = "USERNAME",
  /** User type (site admin, service account, regular user). */
  UserType = "USER_TYPE",
}

/** SiteUsersDateRangeInput argument to filter based on date range or date equals to null */
export type SiteUsersDateRangeInput = {
  /** Equal to Null */
  empty?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** Greater than or equal to */
  gte?: InputMaybe<Scalars["DateTime"]["input"]>;
  /** Less than or equal to */
  lte?: InputMaybe<Scalars["DateTime"]["input"]>;
  /** Negation */
  not?: InputMaybe<Scalars["Boolean"]["input"]>;
};

/** SiteUsersNumberRangeInput argument to filter based on the number range */
export type SiteUsersNumberRangeInput = {
  /** Less than or equal to */
  gte?: InputMaybe<Scalars["Float"]["input"]>;
  /** Greater than or equal to */
  lte?: InputMaybe<Scalars["Float"]["input"]>;
};

/** The direction in which to sort a list of results. */
export enum SortDirection {
  /** Ascending order. */
  Asc = "ASC",
  /** Descending order. */
  Desc = "DESC",
}

/** Speaker type, human or assistant */
export enum SpeakerType {
  Assistant = "ASSISTANT",
  Human = "HUMAN",
}

/** Input for submitBatchChangeAgentAskUserResponse. */
export type SubmitBatchChangeAgentAskUserResponseInput = {
  /** Answers keyed by the IDs from the ask_user tool call arguments. */
  answers: Array<BatchChangeAgentAskUserAnswerInput>;
  /** The processing message that contains the pending ask_user tool call. */
  messageID: Scalars["ID"]["input"];
  /** The model-emitted ask_user tool call ID being answered. */
  toolCallID: Scalars["String"]["input"];
};

/** Input for submitBatchChangeAgentThreadMessage. */
export type SubmitBatchChangeAgentThreadMessageInput = {
  /** The user message to submit. */
  message: BatchChangeAgentMessageInput;
  /** Targets an existing run; omitted to submit a new message. */
  steer?: InputMaybe<BatchChangeAgentSteerInput>;
  /** The ID of the thread receiving the message. */
  threadID: Scalars["ID"]["input"];
};

/** Input for submitBatchChangeAgentToolApproval. */
export type SubmitBatchChangeAgentToolApprovalInput = {
  /** The user's decision. */
  decision: BatchChangeAgentToolApprovalDecision;
  /**
   * How far an ALLOW decision extends. Non-ONCE values are only valid when
   * decision is ALLOW and the approval's findings name at least one secret.
   * Omitted or null values apply to this decision only (ONCE).
   */
  grantScope?: InputMaybe<BatchChangeAgentToolApprovalGrantScope>;
  /** The processing message that contains the pending, approval-gated tool call. */
  messageID: Scalars["ID"]["input"];
  /**
   * Free-text feedback for the agent. Required when decision is REQUEST_CHANGES;
   * ignored otherwise.
   */
  note?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Publication choices for an ALLOW publication decision. Omit for secret
   * approvals and REQUEST_CHANGES. When omitted on an ALLOW publication decision,
   * approve the reviewed mode for this agent only.
   */
  publication?: InputMaybe<BatchChangeAgentPublicationApprovalInput>;
  /** The model-emitted tool call ID being approved. */
  toolCallID: Scalars["String"]["input"];
};

/** Input for submitting a review for a code-host change request. */
export type SubmitChangeRequestReviewInput = {
  /** The review action to submit. */
  action: ChangeRequestReviewAction;
  /**
   * An optional review comment. A non-empty body is required for
   * REQUEST_CHANGES actions, and for COMMENT actions without threads.
   */
  body?: InputMaybe<Scalars["String"]["input"]>;
  /** The change request head commit that was reviewed. */
  expectedHeadOID: Scalars["GitObjectID"]["input"];
  /** The change request's stable identifier within its repository. */
  externalID: Scalars["String"]["input"];
  /** The repository containing the change request. */
  repository: Scalars["ID"]["input"];
  /**
   * Threads of inline comments to start with the review. Their lines refer to
   * the diff of expectedHeadOID. The code host posts the review and its
   * threads together, or none of them.
   */
  threads?: InputMaybe<Array<ChangeRequestReviewDraftThread>>;
};

/** The outcome of submitting a change-request review. */
export enum SubmitChangeRequestReviewStatus {
  CredentialRequired = "CREDENTIAL_REQUIRED",
  HeadChanged = "HEAD_CHANGED",
  InvalidState = "INVALID_STATE",
  NotFound = "NOT_FOUND",
  PermissionDenied = "PERMISSION_DENIED",
  Success = "SUCCESS",
  Unsupported = "UNSUPPORTED",
}

/** EXPERIMENTAL: This type may make backwards-incompatible changes in the future. */
export type SurroundingLines = {
  /** The number of lines after the current line to include. */
  linesAfter?: InputMaybe<Scalars["Int"]["input"]>;
  /** The number of lines before the current line to include. */
  linesBefore?: InputMaybe<Scalars["Int"]["input"]>;
};

/** Input for a user satisfaction (NPS) survey submission. */
export type SurveySubmissionInput = {
  /** The answer to "What would make Sourcegraph better?" */
  better?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * User-provided email address, if there is no currently authenticated user. If there is, this value
   * will not be used.
   */
  email?: InputMaybe<Scalars["String"]["input"]>;
  /** The answer to "What do you use Sourcegraph for?". */
  otherUseCase?: InputMaybe<Scalars["String"]["input"]>;
  /** User's likelihood of recommending Sourcegraph to a friend, from 0-10. */
  score: Scalars["Int"]["input"];
};

/** Possible answers to "You use Sourcegraph to..." in the NPS Survey. */
export enum SurveyUseCase {
  FixSecurityVulnerabilities = "FIX_SECURITY_VULNERABILITIES",
  ImproveCodeQuality = "IMPROVE_CODE_QUALITY",
  RespondToIncidents = "RESPOND_TO_INCIDENTS",
  ReuseCode = "REUSE_CODE",
  UnderstandNewCode = "UNDERSTAND_NEW_CODE",
}

/** EXPERIMENTAL: This type may make backwards-incompatible changes in the future. */
export type SymbolComparator = {
  /** Describes how the symbol name should be compared. */
  name: SymbolNameComparator;
  /**
   * Describes the provenance of the symbol. This value should be based
   * on the provenance value obtained from the CodeGraphData type.
   */
  provenance: CodeGraphDataProvenanceComparator;
};

/**
 * All possible kinds of symbols. This set matches that of the Language Server Protocol
 * (https://microsoft.github.io/language-server-protocol/specification#workspace_symbol).
 */
export enum SymbolKind {
  Array = "ARRAY",
  Boolean = "BOOLEAN",
  Class = "CLASS",
  Constant = "CONSTANT",
  Constructor = "CONSTRUCTOR",
  Enum = "ENUM",
  Enummember = "ENUMMEMBER",
  Event = "EVENT",
  Field = "FIELD",
  File = "FILE",
  Function = "FUNCTION",
  Interface = "INTERFACE",
  Key = "KEY",
  Method = "METHOD",
  Module = "MODULE",
  Namespace = "NAMESPACE",
  Null = "NULL",
  Number = "NUMBER",
  Object = "OBJECT",
  Operator = "OPERATOR",
  Package = "PACKAGE",
  Property = "PROPERTY",
  String = "STRING",
  Struct = "STRUCT",
  Typeparameter = "TYPEPARAMETER",
  Unknown = "UNKNOWN",
  Variable = "VARIABLE",
}

/** EXPERIMENTAL: This type may make backwards-incompatible changes in the future. */
export type SymbolNameComparator = {
  /** Checks for exact equality. */
  equals?: InputMaybe<Scalars["String"]["input"]>;
};

/** EXPERIMENTAL: This type may change in a backwards-compatible way. */
export enum SymbolRole {
  Definition = "DEFINITION",
  /**
   * Applicable for forward declarations in languages with header files (C, C++ etc.)
   * as well as standalone signatures in languages with separate interface files (OCaml etc.).
   */
  ForwardDefinition = "FORWARD_DEFINITION",
  Reference = "REFERENCE",
}

/**
 * Categorizes a usage based on its relationship to the symbol of interest.
 *
 * This enum may be expanded in the future.
 *
 * EXPERIMENTAL: This type may change in a backwards-incompatible way in the future.
 */
export enum SymbolUsageKind {
  /**
   * Denotes a usage as being a definition.
   *
   * interface Animal:
   *     sound()
   *
   * class Dog implements Animal:
   *     sound() override { ... }
   *
   * func makeSounds(animal: Animal, dog: Dog):
   *     animal.sound()
   *     //     ^---^ (1)
   *     dog.sound()
   *     //  ^---^ (2)
   *
   * Here, usagesForSymbol for (1) will return a Definition usage for Animal.sound().
   * Similarly, usagesForSymbol for (2) will return a Definition usage for Dog.sound().
   *
   * In the general case, a symbol may have multiple definitions.
   * Here are some examples:
   *
   * 1. Python allows for multiple inheritance, so the same field can
   *    be declared in multiple parent classes. In such a situation,
   *    even Precise results may have multiple definitions.
   * 2. A function may have different definitions based on the build
   *    configuration, such as for macOS vs Windows. A precise SCIP indexer
   *    may unify all such definitions into a single index as SCIP
   *    currently (as of June 20 2024) doesn't support tracking build
   *    configuration.
   * 3. Syntactic or search-based results may not be able to find the
   *    exact definition, so they may return a superset of the full set
   *    of definitions.
   */
  Definition = "DEFINITION",
  /**
   * Denotes a usage as being an 'implementation', generally of a method, interface
   * or similar (the exact terminology varies across languages - traits, protocols etc.).
   *
   * For example, consider the following pseudocode:
   *
   * interface Animal:
   * //        ^----^ (1)
   *     sound()
   * //  ^---^ (2)
   *
   * class Dog implements Animal:
   *     sound() override { ... }
   *
   * Here, usagesForSymbol for (1) will return an Implementation usage for Dog.
   * Similarly, usagesForSymbol for (2) will return an Implementation usage for Dog.sound().
   *
   * As of June 20 2024, Implementation usages are only supported by
   * Precise indexers. Syntactic and search-based usagesForSymbol will mark all
   * such usages as Reference.
   */
  Implementation = "IMPLEMENTATION",
  /**
   * Denotes a usage as being a reference. References are unified across
   * the inheritance hierarchy. For example, consider the following pseudocode:
   *
   * interface Animal:
   *     sound()
   *
   * class Dog implements Animal:
   *     sound() override { ... }
   *
   * func makeSounds(animal: Animal, dog: Dog):
   *     animal.sound()
   *     //     ^---^ (1)
   *     dog.sound()
   *     //  ^---^ (2)
   *
   * Here, usagesForSymbol for both (1) and (2) will return Reference usages
   * for both Animal.sound() and Dog.sound().
   * - For (1), it makes sense to also return reference usages for Dog.sound()
   *   because 'animal' may actually be a Dog.
   * - For (2), it makes sense to also return reference usages for Animal.sound()
   *   because 'dog' value may be up-cast to Animal at some point and the
   *   and 'sound()' might be called on it after that.
   */
  Reference = "REFERENCE",
  /**
   * Denotes a usage as being a 'super', generally of a method, type or similar.
   * The exact terminology varies across languages and the syntax under question -
   * for functions, it might be 'superclass method', 'interface method', 'trait method' etc.
   * and for types, it might be 'superclass', 'interface', 'trait' etc.
   *
   * For example, consider the following pseudocode:
   *
   * interface Animal:
   *     sound()
   *
   * class Dog implements Animal:
   *     sound() override { ... }
   *
   * func bark(dog: Dog):
   *     //         ^-^ (1)
   *     dog.sound()
   *     //  ^---^ (2)
   *
   * Here, usagesForSymbol for (1) will return a Super usage for Animal.
   * Similarly, usagesForSymbol for (2) will return a Super usage for Animal.sound().
   *
   * As of June 20 2024, Super usages are only supported by
   * Precise indexers. Syntactic and search-based usagesForSymbol will mark all
   * such usages as Reference.
   *
   * UI note: Strictly speaking, depending on the exact symbol and language under
   * consideration, 'Super' usages would be better be grouped under a heading like:
   *
   * - Method specification (for methods satisfying the signature of an interface
   *   method in Go or Java)
   * - Interface (for types implementing an interface in Go or Java)
   * - Trait method (for methods satisfying the signature of a trait method in Rust)
   * - Trait (for types implementing a trait in Rust)
   *
   * and so on. Due to this large variation across languages, we've chosen
   * to group all such usages under 'Super' for now.
   *
   * Historical note: This was previously called 'prototype' in the old API.
   * However, 'prototype' has a specific meaning in C++ different from our usage,
   * so we recommend avoiding the term 'prototype' in the UI.
   */
  Super = "SUPER",
}

/** Billing-related metadata for a telemetry event. */
export type TelemetryEventBillingMetadataInput = {
  /**
   * Billing category ID the event falls into.
   *
   * IDs must come from a static set of values in libraries - it is left as a
   * string in the API to allow some flexibility.
   */
  category: Scalars["String"]["input"];
  /**
   * Billing product ID associated with the event.
   *
   * IDs must come from a static set of values in libraries - it is left as a
   * string in the API to allow some flexibility.
   */
  product: Scalars["String"]["input"];
};

/** Properties comprising a telemetry V2 event that can be reported by a client. */
export type TelemetryEventInput = {
  /**
   * Action associated with the event in camelCase, e.g. 'pageView'.
   *
   * Action names must come from a static set of values in libraries - it is
   * left as a string in the API to allow some flexibility.
   */
  action: Scalars["String"]["input"];
  /**
   * Feature associated with the event in camelCase, e.g. 'myFeature'.
   *
   * Feature names must come from a static set of values in libraries - it is
   * left as a string in the API to allow some flexibility.
   */
  feature: Scalars["String"]["input"];
  /**
   * Optional marketing campaign tracking parameters.
   *
   * 🚨 SECURITY: This metadata is NEVER exported from private Sourcegraph instances,
   * and is only exported for events tracked in the public Sourcegraph.com instance.
   */
  marketingTracking?: InputMaybe<TelemetryEventMarketingTrackingInput>;
  /** Parameters of the event. */
  parameters: TelemetryEventParametersInput;
  /** Information about where this event came from. */
  source: TelemetryEventSourceInput;
  /**
   * Timestamp at which the time was recorded. If not provided, a timestamp is
   * generated when the server receives the event, but this does not guarantee
   * consistent ordering or accuracy.
   *
   * This parameter is only available in Sourcegraph 5.2.5 and later.
   */
  timestamp?: InputMaybe<Scalars["DateTime"]["input"]>;
};

/**
 * Marketing campaign tracking parameters for a telemetry V2 event.
 *
 * 🚨 SECURITY: This metadata is NEVER exported from private Sourcegraph instances,
 * and is only exported for events tracked in the public Sourcegraph.com instance.
 */
export type TelemetryEventMarketingTrackingInput = {
  /**
   * Cohort ID to identify the user as part of a specific A/B test.
   * @deprecated use 'lib/marketingtracking' instead
   */
  cohortID?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Device session ID to identify the user's session.
   * @deprecated use 'lib/marketingtracking' instead
   */
  deviceSessionID?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Initial URL the user landed on.
   * @deprecated use 'lib/marketingtracking' instead
   */
  firstSourceURL?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Last source URL visited by the user.
   * @deprecated use 'lib/marketingtracking' instead
   */
  lastSourceURL?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Referrer URL that refers the user to Sourcegraph.
   * @deprecated use 'lib/marketingtracking' instead
   */
  referrer?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * First URL the user visited in their current session.
   * @deprecated use 'lib/marketingtracking' instead
   */
  sessionFirstURL?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * Session referrer URL for the user.
   * @deprecated use 'lib/marketingtracking' instead
   */
  sessionReferrer?: InputMaybe<Scalars["String"]["input"]>;
  /** URL the event occurred on. */
  url?: InputMaybe<Scalars["String"]["input"]>;
};

/** A single, PII-free metadata item for telemetry V2 events. */
export type TelemetryEventMetadataInput = {
  /** The key identifying this metadata entry. */
  key: Scalars["String"]["input"];
  /**
   * Numeric value associated with the key. Enforcing numeric values eliminates
   * risks of accidentally shipping sensitive or private data.
   *
   * The value type in the schema is JSONValue for flexibility, but we ONLY
   * accept numeric values (integers and floats) - any other value will be
   * rejected.
   */
  value: Scalars["JSONValue"]["input"];
};

/** Properties of a telemetry V2 event. */
export type TelemetryEventParametersInput = {
  /** Billing-related metadata. */
  billingMetadata?: InputMaybe<TelemetryEventBillingMetadataInput>;
  /**
   * Optional interaction ID that can be provided to indicate the interaction
   * this event belongs to. It overrides the X-Sourcegraph-Interaction-ID header
   * if one is set on the request recording the event.
   *
   * This parameter is only available in Sourcegraph 5.2.4 and later.
   */
  interactionID?: InputMaybe<Scalars["String"]["input"]>;
  /** Strictly typed metadata that must not contain any sensitive data or PII. */
  metadata?: InputMaybe<Array<TelemetryEventMetadataInput>>;
  /**
   * Private metadata in JSON format. Unlike metadata, values can be of any type,
   * not just numeric.
   *
   * 🚨 SECURITY: This metadata is NOT exported from instances by default, as it
   * can contain arbitrarily-shaped data that may accidentally contain sensitive
   * or private contents.
   */
  privateMetadata?: InputMaybe<Scalars["JSONValue"]["input"]>;
  /**
   * Version of the event parameters, used for indicating the "shape" of this
   * event's metadata.
   */
  version: Scalars["Int"]["input"];
};

/** Properties comprising the source of a telemetry V2 event reported by a client. */
export type TelemetryEventSourceInput = {
  /** Source client of the event. */
  client: Scalars["String"]["input"];
  /** Version of the source client of the event. */
  clientVersion?: InputMaybe<Scalars["String"]["input"]>;
};

/** How a search index job built the shards of the generation it published. */
export enum TextSearchIndexBuild {
  /**
   * The job built shards only for changed files, on top of the latest
   * generation's shards.
   */
  Delta = "DELTA",
  /** The job built every shard. */
  Full = "FULL",
  /**
   * The job reused the latest generation's shards with new repository
   * metadata, such as after a rename or visibility change.
   */
  Metadata = "METADATA",
}

/** How a finished search index job ended. */
export enum TextSearchIndexJobOutcome {
  /** The job failed. */
  Failed = "FAILED",
  /** The job published a new index generation. */
  Published = "PUBLISHED",
  /**
   * The job published the index generation a retired repository had, because
   * it was still current.
   */
  Restored = "RESTORED",
  /**
   * The job removed a deleted or blocked repository from search by publishing
   * a tombstone.
   */
  Retired = "RETIRED",
  /**
   * The job had nothing to index, such as a repository that is not cloned yet.
   * It is not retried.
   */
  Skipped = "SKIPPED",
  /** A newer publication replaced the job's generation before it was searched. */
  Superseded = "SUPERSEDED",
  /** The job found the index already current. */
  Unchanged = "UNCHANGED",
}

/** A step of a search index job, in the order indexers go through them. */
export enum TextSearchIndexJobPhase {
  /** An indexer claimed the job. */
  Claimed = "CLAIMED",
  /** The indexer is fetching the repository from gitserver. */
  Fetching = "FETCHING",
  /** The indexer is building shards. */
  Indexing = "INDEXING",
  /** The indexer is asking webservers to prepare the generation. */
  Preparing = "PREPARING",
  /** The indexer is publishing the generation. */
  Publishing = "PUBLISHING",
  /** The indexer is resolving the repository's index options and branches. */
  Resolving = "RESOLVING",
  /** The stored phase is not recognized by this Sourcegraph version. */
  Unknown = "UNKNOWN",
  /** The indexer is uploading shards and the manifest to object storage. */
  Uploading = "UPLOADING",
}

/** Why a repository was queued for search indexing with the Zoekt indexer. */
export enum TextSearchIndexJobReason {
  /** A fetch changed the repository's refs. */
  Fetch = "FETCH",
  /**
   * An older Zoekt index format or feature version built the repository's
   * index.
   */
  FormatUpgrade = "FORMAT_UPGRADE",
  /** An administrator requested reindexing. */
  Manual = "MANUAL",
  /** The repository has no index yet. */
  NotIndexed = "NOT_INDEXED",
  /** The repository's indexing options changed. */
  Options = "OPTIONS",
  /** The periodic reconciler found the index out of date. */
  Reconcile = "RECONCILE",
  /** Webservers could not load the repository's index. */
  Repair = "REPAIR",
  /**
   * The repository was deleted or blocked, or its retired index can be
   * released.
   */
  Retire = "RETIRE",
  /** The stored reason is not recognized by this Sourcegraph version. */
  Unknown = "UNKNOWN",
}

/** The state of a search index job with the Zoekt indexer. */
export enum TextSearchIndexJobState {
  /** An attempt failed and the job is queued to retry. */
  Errored = "ERRORED",
  /** The job's last attempt failed and it is not retried. */
  Failed = "FAILED",
  /** An indexer is running the job. */
  Processing = "PROCESSING",
  /** The job is waiting for an indexer. */
  Queued = "QUEUED",
  /** The job finished with an outcome other than FAILED, including SKIPPED. */
  Succeeded = "SUCCEEDED",
}

/** A time scope defined using a time interval (ex. 5 days) */
export type TimeIntervalStepInput = {
  /** The time unit for the interval. */
  unit: TimeIntervalStepUnit;
  /** The value for the interval. */
  value: Scalars["Int"]["input"];
};

/** Time interval units. */
export enum TimeIntervalStepUnit {
  Day = "DAY",
  Hour = "HOUR",
  Month = "MONTH",
  Week = "WEEK",
  Year = "YEAR",
}

/** A custom time scope for an insight data series. */
export type TimeScopeInput = {
  /** Sets a time scope using a step interval (intervals of time). */
  stepInterval?: InputMaybe<TimeIntervalStepInput>;
};

/** Input for transferBatchChangeAgentsOwnership. */
export type TransferBatchChangeAgentsOwnershipInput = {
  /** The IDs of the agents. */
  ids: Array<Scalars["ID"]["input"]>;
  /**
   * New names for the agents' batch changes, set in the same transaction, for
   * example when the new owner already has a batch change with that name. Each
   * agent must be in ids.
   */
  newBatchChangeNames?: InputMaybe<Array<BatchChangeAgentNewBatchChangeNameInput>>;
  /** The ID of the user who becomes the new owner. */
  newOwner: Scalars["ID"]["input"];
};

/** Input for updating an auth provider wizard draft. */
export type UpdateAuthProviderWizardDraftInput = {
  /** If true, clears the last validation result and timestamp. */
  clearValidationResult?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** Optional display name for this draft. */
  displayName?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * The step configuration as a JSON string. This stores all the configuration values
   * collected during the auth provider wizard process.
   */
  stepConfiguration?: InputMaybe<Scalars["JSONCString"]["input"]>;
};

/** Input for updateBatchChangeAgentQueuedMessage. */
export type UpdateBatchChangeAgentQueuedMessageInput = {
  /** The ID of the queued message. */
  id: Scalars["ID"]["input"];
  /** The new text and attachments. */
  message: BatchChangeAgentMessageInput;
};

/** Input for updateBatchChangeAgentTitle. */
export type UpdateBatchChangeAgentTitleInput = {
  /** The ID of the agent whose title is being updated. */
  id: Scalars["ID"]["input"];
  /**
   * The new display title for the agent. Leading and trailing whitespace is
   * trimmed; the trimmed value must not be empty.
   */
  title: Scalars["String"]["input"];
};

/** Input for updateBatchChangeAgentVisibility. */
export type UpdateBatchChangeAgentVisibilityInput = {
  /** The ID of the agent. */
  id: Scalars["ID"]["input"];
  /** Who can find the agent. */
  visibility: BatchChangeAgentVisibility;
};

/** The exact Markdown to save, including an empty string to clear the description. */
export type UpdateChangeRequestDescriptionInput = {
  /** The new description, without Markdown rendering or whitespace normalization. */
  body: Scalars["String"]["input"];
  /** The changeset to edit. */
  changeRequest: Scalars["ID"]["input"];
  /** The description the viewer started editing, used to detect stale edits. */
  expectedBody: Scalars["String"]["input"];
};

/** Input for changing a changeset's link. */
export type UpdateChangeRequestLinkInput = {
  /** The link. */
  id: Scalars["ID"]["input"];
  /**
   * The text to show for the link, at most 100 characters. Leading and
   * trailing whitespace is removed. Empty shows the URL's host instead.
   */
  label?: InputMaybe<Scalars["String"]["input"]>;
  /** The absolute HTTP(S) URL to link to, at most 2048 characters. */
  url: Scalars["String"]["input"];
};

/** Input for editing a change request review comment. */
export type UpdateChangeRequestReviewCommentInput = {
  /** The comment's new body as code-host markup. */
  body: Scalars["String"]["input"];
  /** The comment to edit. */
  comment: Scalars["ID"]["input"];
};

/** The title to save. */
export type UpdateChangeRequestTitleInput = {
  /** The changeset to edit. */
  changeRequest: Scalars["ID"]["input"];
  /** The title the viewer started editing, used to detect stale edits. */
  expectedTitle: Scalars["String"]["input"];
  /** The new title. Surrounding whitespace is removed. */
  title: Scalars["String"]["input"];
};

/**
 * Input for updating a connector. The URL and the authentication type can't be
 * changed, so that the connector's credentials never go to another server;
 * create a new connector instead.
 */
export type UpdateConnectorInput = {
  /**
   * How Sourcegraph authenticates to the MCP server. Must be the connector's
   * current authentication type.
   */
  authType: ConnectorAuthType;
  /**
   * New credentials for BASIC, encoded as base64(username:password) without
   * the Basic prefix. Omit to keep the current credentials.
   */
  basicToken?: InputMaybe<Scalars["String"]["input"]>;
  /** A new bearer token for BEARER. Omit to keep the current token. */
  bearerToken?: InputMaybe<Scalars["String"]["input"]>;
  /** The custom headers. Omit to keep the current headers. */
  headers?: InputMaybe<Array<ConnectorHeaderInput>>;
  /** A human-friendly name, such as "Sourcegraph". */
  name: Scalars["String"]["input"];
  /** A preregistered OAuth client ID. Omit to use dynamic client registration. */
  oauthClientID?: InputMaybe<Scalars["String"]["input"]>;
  /**
   * A new secret for the preregistered OAuth client. Omit to keep the current
   * secret of the same client.
   */
  oauthClientSecret?: InputMaybe<Scalars["String"]["input"]>;
  /** Prefix of the connector's tool names. */
  slug: Scalars["String"]["input"];
};

/** Fields to update for an existing external service. */
export type UpdateExternalServiceInput = {
  /** The updated config, if provided. */
  config?: InputMaybe<Scalars["String"]["input"]>;
  /** The updated display name, if provided. */
  displayName?: InputMaybe<Scalars["String"]["input"]>;
  /** The id of the external service to update. */
  id: Scalars["ID"]["input"];
};

/** Input object for update insight series mutation. */
export type UpdateInsightSeriesInput = {
  /** The desired activity state (enabled or disabled) for the series. */
  enabled?: InputMaybe<Scalars["Boolean"]["input"]>;
  /** Unique ID for the series. */
  seriesId: Scalars["String"]["input"];
};

/** Input object for updating a dashboard. */
export type UpdateInsightsDashboardInput = {
  /** Permissions to grant to the dashboard. */
  grants?: InputMaybe<InsightsPermissionGrantsInput>;
  /** Dashboard title. */
  title?: InputMaybe<Scalars["String"]["input"]>;
};

/** Input for updating a repository statistics insight. */
export type UpdateInventoryStatsInsightInput = {
  /** The complete list of series metrics to track (max 3). */
  dataSeries: Array<InventoryStatsSeriesInput>;
  /** Options for this chart. */
  presentationOptions: LineChartOptionsInput;
  /** The scope of repositories. */
  repositoryScope?: InputMaybe<RepositoryScopeInput>;
  /** The scope of time. */
  timeScope?: InputMaybe<TimeScopeInput>;
  /** The default values for filters and aggregates for this chart. */
  viewControls: InsightViewControlsInput;
};

/** Input for updating a line chart search insight. */
export type UpdateLineChartSearchInsightInput = {
  /** The complete list of data series on this line chart. Note: excluding a data series will remove it. */
  dataSeries: Array<LineChartSearchInsightDataSeriesInput>;
  /** The presentation options for this line chart. */
  presentationOptions: LineChartOptionsInput;
  /** The scope of repositories for the insight, this scope will apply to all dataSeries unless another scope is provided by a series. */
  repositoryScope?: InputMaybe<RepositoryScopeInput>;
  /** The time scope for this insight, this scope will apply to all dataSeries unless another scope is provided by a series. */
  timeScope?: InputMaybe<TimeScopeInput>;
  /** The default values for filters and aggregates for this line chart. */
  viewControls: InsightViewControlsInput;
};

/** Input for updating a pie chart search insight */
export type UpdatePieChartSearchInsightInput = {
  /** Options for this pie chart. */
  presentationOptions: PieChartOptionsInput;
  /** The query string. */
  query: Scalars["String"]["input"];
  /** The scope of repositories. */
  repositoryScope: RepositoryScopeInput;
};

/** A period of time in which a set of users have been active. */
export enum UserActivePeriod {
  /** All time. */
  AllTime = "ALL_TIME",
  /** Since the first day of the current month at 00:00 UTC. */
  ThisMonth = "THIS_MONTH",
  /** Since the latest Monday at 00:00 UTC. */
  ThisWeek = "THIS_WEEK",
  /** Since today at 00:00 UTC. */
  Today = "TODAY",
}

/** A user event. */
export enum UserEvent {
  Codeintel = "CODEINTEL",
  Codeintelintegration = "CODEINTELINTEGRATION",
  Codeintelintegrationrefs = "CODEINTELINTEGRATIONREFS",
  Codeintelrefs = "CODEINTELREFS",
  Pageview = "PAGEVIEW",
  Searchquery = "SEARCHQUERY",
  Stageautomate = "STAGEAUTOMATE",
  Stagecode = "STAGECODE",
  Stageconfigure = "STAGECONFIGURE",
  Stagedeploy = "STAGEDEPLOY",
  /** Product stages */
  Stagemanage = "STAGEMANAGE",
  Stagemonitor = "STAGEMONITOR",
  Stagepackage = "STAGEPACKAGE",
  Stageplan = "STAGEPLAN",
  Stagereview = "STAGEREVIEW",
  Stagesecure = "STAGESECURE",
  Stageverify = "STAGEVERIFY",
}

/** Input type of a user (identified either by username or email address) with its repository permission. */
export type UserPermissionInput = {
  /**
   * Depending on the bindID option in the permissions.userMapping site configuration property,
   * the elements of the list are either all usernames (bindID of "username") or all email
   * addresses (bindID of "email").
   */
  bindID: Scalars["String"]["input"];
  /** The highest level of repository permission. */
  permission?: InputMaybe<RepositoryPermission>;
};

/** A user (identified either by username or email address) with its sub-repository permissions. */
export type UserSubRepoPermission = {
  /**
   * Depending on the bindID option in the permissions.userMapping site configuration property,
   * the elements of the list are either all usernames (bindID of "username") or all email
   * addresses (bindID of "email").
   */
  bindID: Scalars["String"]["input"];
  /**
   * DEPRECATED
   * An array of paths that the user is not allowed to access, in glob format.
   * @deprecated use paths instead.
   */
  pathExcludes?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /**
   * DEPRECATED
   * An array of paths that the user is allowed to access, in glob format.
   * @deprecated use paths instead.
   */
  pathIncludes?: InputMaybe<Array<Scalars["String"]["input"]>>;
  /**
   * An array of paths in glob format. Paths starting with a minus (-)
   * (i.e. "-/dev/private") prevent access, otherwise paths grant access.
   * The last applicable path takes precedence.
   * When paths is set, pathIncludes and pathExcludes are ignored.
   */
  paths?: InputMaybe<Array<Scalars["String"]["input"]>>;
};

/** An external service configuration to validate without saving it. */
export type ValidateExternalServiceConfigInput = {
  /** The JSON configuration of the external service. */
  config: Scalars["String"]["input"];
  /** The kind of external service. */
  kind: ExternalServiceKind;
};

/** The possible kinds of a workspace. */
export enum WorkspaceCodeHostKind {
  /** Currently Bitbucket.org only via api token. */
  BitbucketCloud = "BITBUCKET_CLOUD",
  /** Currently GitHub.com only via a Sourcegraph-owned GitHub App. */
  Github = "GITHUB",
  /** Currently GitLab.com only via a user-provided access token. */
  Gitlab = "GITLAB",
}

export type OperationIdFragment = { __typename?: "BulkOperation"; id: string };

type ChangesetId_ExternalChangeset_Fragment = { __typename?: "ExternalChangeset"; id: string };

type ChangesetId_HiddenExternalChangeset_Fragment = { __typename?: "HiddenExternalChangeset"; id: string };

export type ChangesetIdFragment = ChangesetId_ExternalChangeset_Fragment | ChangesetId_HiddenExternalChangeset_Fragment;

export type PublishChangesetMutationVariables = Exact<{
  batchChange: Scalars["ID"]["input"];
  changeset: Scalars["ID"]["input"];
}>;

export type PublishChangesetMutation = {
  __typename?: "Mutation";
  publishChangesets: { __typename?: "BulkOperation"; id: string };
};

export type ReenqueueChangesetMutationVariables = Exact<{
  changeset: Scalars["ID"]["input"];
}>;

export type ReenqueueChangesetMutation = {
  __typename?: "Mutation";
  reenqueueChangeset:
    { __typename?: "ExternalChangeset"; id: string } | { __typename?: "HiddenExternalChangeset"; id: string };
};

export type MergeChangesetMutationVariables = Exact<{
  batchChange: Scalars["ID"]["input"];
  changeset: Scalars["ID"]["input"];
  squash?: InputMaybe<Scalars["Boolean"]["input"]>;
}>;

export type MergeChangesetMutation = {
  __typename?: "Mutation";
  mergeChangesets: { __typename?: "BulkOperation"; id: string };
};

export type DismissNotificationMutationVariables = Exact<{
  id: Scalars["ID"]["input"];
}>;

export type DismissNotificationMutation = {
  __typename?: "Mutation";
  dismissNotification: { __typename?: "Notification"; id: string; dismissedAt?: any | null };
};

export type BatchChangeFragment = {
  __typename?: "BatchChange";
  id: string;
  url: string;
  name: string;
  description?: string | null;
  state: BatchChangeState;
  updatedAt: any;
  namespace:
    | { __typename?: "Org"; id: string; namespaceName: string }
    | { __typename?: "User"; id: string; namespaceName: string };
  creator?: { __typename?: "User"; username: string; displayName?: string | null } | null;
  changesetsStats: {
    __typename?: "ChangesetsStats";
    total: number;
    merged: number;
    open: number;
    closed: number;
    failed: number;
    unpublished: number;
    draft: number;
  };
};

export type GetBatchChangesQueryVariables = Exact<{ [key: string]: never }>;

export type GetBatchChangesQuery = {
  __typename?: "Query";
  batchChanges: {
    __typename?: "BatchChangeConnection";
    nodes: Array<{
      __typename?: "BatchChange";
      id: string;
      url: string;
      name: string;
      description?: string | null;
      state: BatchChangeState;
      updatedAt: any;
      namespace:
        | { __typename?: "Org"; id: string; namespaceName: string }
        | { __typename?: "User"; id: string; namespaceName: string };
      creator?: { __typename?: "User"; username: string; displayName?: string | null } | null;
      changesetsStats: {
        __typename?: "ChangesetsStats";
        total: number;
        merged: number;
        open: number;
        closed: number;
        failed: number;
        unpublished: number;
        draft: number;
      };
    }>;
  };
};

type Changeset_ExternalChangeset_Fragment = {
  __typename: "ExternalChangeset";
  externalID?: string | null;
  title?: string | null;
  reviewState?: ChangesetReviewState | null;
  checkState: ChangesetCheckState;
  id: string;
  state: ChangesetState;
  updatedAt: any;
  repository: { __typename?: "Repository"; name: string };
  externalURL?: { __typename?: "ExternalLink"; url: string; serviceKind?: ExternalServiceKind | null } | null;
};

type Changeset_HiddenExternalChangeset_Fragment = {
  __typename: "HiddenExternalChangeset";
  id: string;
  state: ChangesetState;
  updatedAt: any;
};

export type ChangesetFragment = Changeset_ExternalChangeset_Fragment | Changeset_HiddenExternalChangeset_Fragment;

export type GetChangesetsQueryVariables = Exact<{
  namespace: Scalars["ID"]["input"];
  name: Scalars["String"]["input"];
}>;

export type GetChangesetsQuery = {
  __typename?: "Query";
  batchChange?: {
    __typename?: "BatchChange";
    changesets: {
      __typename?: "ChangesetConnection";
      nodes: Array<
        | {
            __typename: "ExternalChangeset";
            externalID?: string | null;
            title?: string | null;
            reviewState?: ChangesetReviewState | null;
            checkState: ChangesetCheckState;
            id: string;
            state: ChangesetState;
            updatedAt: any;
            repository: { __typename?: "Repository"; name: string };
            externalURL?: { __typename?: "ExternalLink"; url: string; serviceKind?: ExternalServiceKind | null } | null;
          }
        | { __typename: "HiddenExternalChangeset"; id: string; state: ChangesetState; updatedAt: any }
      >;
    };
  } | null;
};

export type BlobContentsFragment = {
  __typename?: "GitBlob";
  path: string;
  content: string;
  binary: boolean;
  byteSize: number;
};

export type GetFileContentsQueryVariables = Exact<{
  repo: Scalars["String"]["input"];
  rev: Scalars["String"]["input"];
  path: Scalars["String"]["input"];
}>;

export type GetFileContentsQuery = {
  __typename?: "Query";
  repository?: {
    __typename?: "Repository";
    id: string;
    commit?: {
      __typename?: "GitCommit";
      id: string;
      blob?: { __typename?: "GitBlob"; path: string; content: string; binary: boolean; byteSize: number } | null;
    } | null;
  } | null;
};

export type NotificationFragment = {
  __typename?: "Notification";
  id: string;
  key: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  href?: string | null;
  lastOccurredAt: any;
};

export type GetNotificationsQueryVariables = Exact<{
  first: Scalars["Int"]["input"];
  includePersonal: Scalars["Boolean"]["input"];
}>;

export type GetNotificationsQuery = {
  __typename?: "Query";
  currentUser?: {
    __typename?: "User";
    id: string;
    permissions: {
      __typename?: "PermissionConnection";
      nodes: Array<{ __typename?: "Permission"; displayName: string }>;
    };
    notifications?: {
      __typename?: "NotificationConnection";
      totalCount: number;
      nodes: Array<{
        __typename?: "Notification";
        id: string;
        key: string;
        severity: NotificationSeverity;
        title: string;
        message: string;
        href?: string | null;
        lastOccurredAt: any;
      }>;
    };
  } | null;
};

export type GetSiteNotificationsQueryVariables = Exact<{
  first: Scalars["Int"]["input"];
}>;

export type GetSiteNotificationsQuery = {
  __typename?: "Query";
  site: {
    __typename?: "Site";
    id: string;
    notifications: {
      __typename?: "NotificationConnection";
      totalCount: number;
      nodes: Array<{
        __typename?: "Notification";
        id: string;
        key: string;
        severity: NotificationSeverity;
        title: string;
        message: string;
        href?: string | null;
        lastOccurredAt: any;
      }>;
    };
  };
};

export type RecordEventsMutationVariables = Exact<{
  events: Array<TelemetryEventInput> | TelemetryEventInput;
}>;

export type RecordEventsMutation = {
  __typename?: "Mutation";
  telemetry: {
    __typename?: "TelemetryMutation";
    recordEvents?: { __typename?: "EmptyResponse"; alwaysNil?: string | null } | null;
  };
};

export const OperationIdFragmentDoc = gql`
  fragment OperationID on BulkOperation {
    id
  }
`;
export const ChangesetIdFragmentDoc = gql`
  fragment ChangesetID on Changeset {
    id
  }
`;
export const BatchChangeFragmentDoc = gql`
  fragment BatchChange on BatchChange {
    id
    url
    namespace {
      id
      namespaceName
    }
    name
    description
    creator {
      username
      displayName
    }
    state
    updatedAt
    changesetsStats {
      total
      merged
      open
      closed
      failed
      unpublished
      draft
    }
  }
`;
export const ChangesetFragmentDoc = gql`
  fragment Changeset on Changeset {
    __typename
    id
    state
    updatedAt
    ... on ExternalChangeset {
      repository {
        name
      }
      externalURL {
        url
        serviceKind
      }
      externalID
      title
      reviewState
      checkState
    }
  }
`;
export const BlobContentsFragmentDoc = gql`
  fragment BlobContents on GitBlob {
    path
    content
    binary
    byteSize
  }
`;
export const NotificationFragmentDoc = gql`
  fragment Notification on Notification {
    id
    key
    severity
    title
    message
    href
    lastOccurredAt
  }
`;
export const PublishChangesetDocument = gql`
  mutation PublishChangeset($batchChange: ID!, $changeset: ID!) {
    publishChangesets(batchChange: $batchChange, changesets: [$changeset]) {
      ...OperationID
    }
  }
  ${OperationIdFragmentDoc}
`;
export type PublishChangesetMutationFn = Apollo.MutationFunction<
  PublishChangesetMutation,
  PublishChangesetMutationVariables
>;

/**
 * __usePublishChangesetMutation__
 *
 * To run a mutation, you first call `usePublishChangesetMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `usePublishChangesetMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [publishChangesetMutation, { data, loading, error }] = usePublishChangesetMutation({
 *   variables: {
 *      batchChange: // value for 'batchChange'
 *      changeset: // value for 'changeset'
 *   },
 * });
 */
export function usePublishChangesetMutation(
  baseOptions?: Apollo.MutationHookOptions<PublishChangesetMutation, PublishChangesetMutationVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useMutation<PublishChangesetMutation, PublishChangesetMutationVariables>(
    PublishChangesetDocument,
    options,
  );
}
export type PublishChangesetMutationHookResult = ReturnType<typeof usePublishChangesetMutation>;
export type PublishChangesetMutationResult = Apollo.MutationResult<PublishChangesetMutation>;
export type PublishChangesetMutationOptions = Apollo.BaseMutationOptions<
  PublishChangesetMutation,
  PublishChangesetMutationVariables
>;
export const ReenqueueChangesetDocument = gql`
  mutation ReenqueueChangeset($changeset: ID!) {
    reenqueueChangeset(changeset: $changeset) {
      ...ChangesetID
    }
  }
  ${ChangesetIdFragmentDoc}
`;
export type ReenqueueChangesetMutationFn = Apollo.MutationFunction<
  ReenqueueChangesetMutation,
  ReenqueueChangesetMutationVariables
>;

/**
 * __useReenqueueChangesetMutation__
 *
 * To run a mutation, you first call `useReenqueueChangesetMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `useReenqueueChangesetMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [reenqueueChangesetMutation, { data, loading, error }] = useReenqueueChangesetMutation({
 *   variables: {
 *      changeset: // value for 'changeset'
 *   },
 * });
 */
export function useReenqueueChangesetMutation(
  baseOptions?: Apollo.MutationHookOptions<ReenqueueChangesetMutation, ReenqueueChangesetMutationVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useMutation<ReenqueueChangesetMutation, ReenqueueChangesetMutationVariables>(
    ReenqueueChangesetDocument,
    options,
  );
}
export type ReenqueueChangesetMutationHookResult = ReturnType<typeof useReenqueueChangesetMutation>;
export type ReenqueueChangesetMutationResult = Apollo.MutationResult<ReenqueueChangesetMutation>;
export type ReenqueueChangesetMutationOptions = Apollo.BaseMutationOptions<
  ReenqueueChangesetMutation,
  ReenqueueChangesetMutationVariables
>;
export const MergeChangesetDocument = gql`
  mutation MergeChangeset($batchChange: ID!, $changeset: ID!, $squash: Boolean) {
    mergeChangesets(batchChange: $batchChange, changesets: [$changeset], squash: $squash) {
      ...OperationID
    }
  }
  ${OperationIdFragmentDoc}
`;
export type MergeChangesetMutationFn = Apollo.MutationFunction<MergeChangesetMutation, MergeChangesetMutationVariables>;

/**
 * __useMergeChangesetMutation__
 *
 * To run a mutation, you first call `useMergeChangesetMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `useMergeChangesetMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [mergeChangesetMutation, { data, loading, error }] = useMergeChangesetMutation({
 *   variables: {
 *      batchChange: // value for 'batchChange'
 *      changeset: // value for 'changeset'
 *      squash: // value for 'squash'
 *   },
 * });
 */
export function useMergeChangesetMutation(
  baseOptions?: Apollo.MutationHookOptions<MergeChangesetMutation, MergeChangesetMutationVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useMutation<MergeChangesetMutation, MergeChangesetMutationVariables>(MergeChangesetDocument, options);
}
export type MergeChangesetMutationHookResult = ReturnType<typeof useMergeChangesetMutation>;
export type MergeChangesetMutationResult = Apollo.MutationResult<MergeChangesetMutation>;
export type MergeChangesetMutationOptions = Apollo.BaseMutationOptions<
  MergeChangesetMutation,
  MergeChangesetMutationVariables
>;
export const DismissNotificationDocument = gql`
  mutation DismissNotification($id: ID!) {
    dismissNotification(id: $id) {
      id
      dismissedAt
    }
  }
`;
export type DismissNotificationMutationFn = Apollo.MutationFunction<
  DismissNotificationMutation,
  DismissNotificationMutationVariables
>;

/**
 * __useDismissNotificationMutation__
 *
 * To run a mutation, you first call `useDismissNotificationMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `useDismissNotificationMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [dismissNotificationMutation, { data, loading, error }] = useDismissNotificationMutation({
 *   variables: {
 *      id: // value for 'id'
 *   },
 * });
 */
export function useDismissNotificationMutation(
  baseOptions?: Apollo.MutationHookOptions<DismissNotificationMutation, DismissNotificationMutationVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useMutation<DismissNotificationMutation, DismissNotificationMutationVariables>(
    DismissNotificationDocument,
    options,
  );
}
export type DismissNotificationMutationHookResult = ReturnType<typeof useDismissNotificationMutation>;
export type DismissNotificationMutationResult = Apollo.MutationResult<DismissNotificationMutation>;
export type DismissNotificationMutationOptions = Apollo.BaseMutationOptions<
  DismissNotificationMutation,
  DismissNotificationMutationVariables
>;
export const GetBatchChangesDocument = gql`
  query GetBatchChanges {
    batchChanges(first: 250) {
      nodes {
        ...BatchChange
      }
    }
  }
  ${BatchChangeFragmentDoc}
`;

/**
 * __useGetBatchChangesQuery__
 *
 * To run a query within a React component, call `useGetBatchChangesQuery` and pass it any options that fit your needs.
 * When your component renders, `useGetBatchChangesQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useGetBatchChangesQuery({
 *   variables: {
 *   },
 * });
 */
export function useGetBatchChangesQuery(
  baseOptions?: Apollo.QueryHookOptions<GetBatchChangesQuery, GetBatchChangesQueryVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useQuery<GetBatchChangesQuery, GetBatchChangesQueryVariables>(GetBatchChangesDocument, options);
}
export function useGetBatchChangesLazyQuery(
  baseOptions?: Apollo.LazyQueryHookOptions<GetBatchChangesQuery, GetBatchChangesQueryVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useLazyQuery<GetBatchChangesQuery, GetBatchChangesQueryVariables>(GetBatchChangesDocument, options);
}
// @ts-ignore
export function useGetBatchChangesSuspenseQuery(
  baseOptions?: Apollo.SuspenseQueryHookOptions<GetBatchChangesQuery, GetBatchChangesQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetBatchChangesQuery, GetBatchChangesQueryVariables>;
export function useGetBatchChangesSuspenseQuery(
  baseOptions?: Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetBatchChangesQuery, GetBatchChangesQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetBatchChangesQuery | undefined, GetBatchChangesQueryVariables>;
export function useGetBatchChangesSuspenseQuery(
  baseOptions?: Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetBatchChangesQuery, GetBatchChangesQueryVariables>,
) {
  const options = baseOptions === Apollo.skipToken ? baseOptions : { ...defaultOptions, ...baseOptions };
  return Apollo.useSuspenseQuery<GetBatchChangesQuery, GetBatchChangesQueryVariables>(GetBatchChangesDocument, options);
}
export type GetBatchChangesQueryHookResult = ReturnType<typeof useGetBatchChangesQuery>;
export type GetBatchChangesLazyQueryHookResult = ReturnType<typeof useGetBatchChangesLazyQuery>;
export type GetBatchChangesSuspenseQueryHookResult = ReturnType<typeof useGetBatchChangesSuspenseQuery>;
export type GetBatchChangesQueryResult = Apollo.QueryResult<GetBatchChangesQuery, GetBatchChangesQueryVariables>;
export const GetChangesetsDocument = gql`
  query GetChangesets($namespace: ID!, $name: String!) {
    batchChange(namespace: $namespace, name: $name) {
      changesets {
        nodes {
          ...Changeset
        }
      }
    }
  }
  ${ChangesetFragmentDoc}
`;

/**
 * __useGetChangesetsQuery__
 *
 * To run a query within a React component, call `useGetChangesetsQuery` and pass it any options that fit your needs.
 * When your component renders, `useGetChangesetsQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useGetChangesetsQuery({
 *   variables: {
 *      namespace: // value for 'namespace'
 *      name: // value for 'name'
 *   },
 * });
 */
export function useGetChangesetsQuery(
  baseOptions: Apollo.QueryHookOptions<GetChangesetsQuery, GetChangesetsQueryVariables> &
    ({ variables: GetChangesetsQueryVariables; skip?: boolean } | { skip: boolean }),
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useQuery<GetChangesetsQuery, GetChangesetsQueryVariables>(GetChangesetsDocument, options);
}
export function useGetChangesetsLazyQuery(
  baseOptions?: Apollo.LazyQueryHookOptions<GetChangesetsQuery, GetChangesetsQueryVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useLazyQuery<GetChangesetsQuery, GetChangesetsQueryVariables>(GetChangesetsDocument, options);
}
// @ts-ignore
export function useGetChangesetsSuspenseQuery(
  baseOptions?: Apollo.SuspenseQueryHookOptions<GetChangesetsQuery, GetChangesetsQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetChangesetsQuery, GetChangesetsQueryVariables>;
export function useGetChangesetsSuspenseQuery(
  baseOptions?: Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetChangesetsQuery, GetChangesetsQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetChangesetsQuery | undefined, GetChangesetsQueryVariables>;
export function useGetChangesetsSuspenseQuery(
  baseOptions?: Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetChangesetsQuery, GetChangesetsQueryVariables>,
) {
  const options = baseOptions === Apollo.skipToken ? baseOptions : { ...defaultOptions, ...baseOptions };
  return Apollo.useSuspenseQuery<GetChangesetsQuery, GetChangesetsQueryVariables>(GetChangesetsDocument, options);
}
export type GetChangesetsQueryHookResult = ReturnType<typeof useGetChangesetsQuery>;
export type GetChangesetsLazyQueryHookResult = ReturnType<typeof useGetChangesetsLazyQuery>;
export type GetChangesetsSuspenseQueryHookResult = ReturnType<typeof useGetChangesetsSuspenseQuery>;
export type GetChangesetsQueryResult = Apollo.QueryResult<GetChangesetsQuery, GetChangesetsQueryVariables>;
export const GetFileContentsDocument = gql`
  query GetFileContents($repo: String!, $rev: String!, $path: String!) {
    repository(name: $repo) {
      id
      commit(rev: $rev) {
        id
        blob(path: $path) {
          ...BlobContents
        }
      }
    }
  }
  ${BlobContentsFragmentDoc}
`;

/**
 * __useGetFileContentsQuery__
 *
 * To run a query within a React component, call `useGetFileContentsQuery` and pass it any options that fit your needs.
 * When your component renders, `useGetFileContentsQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useGetFileContentsQuery({
 *   variables: {
 *      repo: // value for 'repo'
 *      rev: // value for 'rev'
 *      path: // value for 'path'
 *   },
 * });
 */
export function useGetFileContentsQuery(
  baseOptions: Apollo.QueryHookOptions<GetFileContentsQuery, GetFileContentsQueryVariables> &
    ({ variables: GetFileContentsQueryVariables; skip?: boolean } | { skip: boolean }),
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useQuery<GetFileContentsQuery, GetFileContentsQueryVariables>(GetFileContentsDocument, options);
}
export function useGetFileContentsLazyQuery(
  baseOptions?: Apollo.LazyQueryHookOptions<GetFileContentsQuery, GetFileContentsQueryVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useLazyQuery<GetFileContentsQuery, GetFileContentsQueryVariables>(GetFileContentsDocument, options);
}
// @ts-ignore
export function useGetFileContentsSuspenseQuery(
  baseOptions?: Apollo.SuspenseQueryHookOptions<GetFileContentsQuery, GetFileContentsQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetFileContentsQuery, GetFileContentsQueryVariables>;
export function useGetFileContentsSuspenseQuery(
  baseOptions?: Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetFileContentsQuery, GetFileContentsQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetFileContentsQuery | undefined, GetFileContentsQueryVariables>;
export function useGetFileContentsSuspenseQuery(
  baseOptions?: Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetFileContentsQuery, GetFileContentsQueryVariables>,
) {
  const options = baseOptions === Apollo.skipToken ? baseOptions : { ...defaultOptions, ...baseOptions };
  return Apollo.useSuspenseQuery<GetFileContentsQuery, GetFileContentsQueryVariables>(GetFileContentsDocument, options);
}
export type GetFileContentsQueryHookResult = ReturnType<typeof useGetFileContentsQuery>;
export type GetFileContentsLazyQueryHookResult = ReturnType<typeof useGetFileContentsLazyQuery>;
export type GetFileContentsSuspenseQueryHookResult = ReturnType<typeof useGetFileContentsSuspenseQuery>;
export type GetFileContentsQueryResult = Apollo.QueryResult<GetFileContentsQuery, GetFileContentsQueryVariables>;
export const GetNotificationsDocument = gql`
  query GetNotifications($first: Int!, $includePersonal: Boolean!) {
    currentUser {
      id
      permissions {
        nodes {
          displayName
        }
      }
      notifications(includeDismissed: false, first: $first) @include(if: $includePersonal) {
        totalCount
        nodes {
          ...Notification
        }
      }
    }
  }
  ${NotificationFragmentDoc}
`;

/**
 * __useGetNotificationsQuery__
 *
 * To run a query within a React component, call `useGetNotificationsQuery` and pass it any options that fit your needs.
 * When your component renders, `useGetNotificationsQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useGetNotificationsQuery({
 *   variables: {
 *      first: // value for 'first'
 *      includePersonal: // value for 'includePersonal'
 *   },
 * });
 */
export function useGetNotificationsQuery(
  baseOptions: Apollo.QueryHookOptions<GetNotificationsQuery, GetNotificationsQueryVariables> &
    ({ variables: GetNotificationsQueryVariables; skip?: boolean } | { skip: boolean }),
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useQuery<GetNotificationsQuery, GetNotificationsQueryVariables>(GetNotificationsDocument, options);
}
export function useGetNotificationsLazyQuery(
  baseOptions?: Apollo.LazyQueryHookOptions<GetNotificationsQuery, GetNotificationsQueryVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useLazyQuery<GetNotificationsQuery, GetNotificationsQueryVariables>(GetNotificationsDocument, options);
}
// @ts-ignore
export function useGetNotificationsSuspenseQuery(
  baseOptions?: Apollo.SuspenseQueryHookOptions<GetNotificationsQuery, GetNotificationsQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetNotificationsQuery, GetNotificationsQueryVariables>;
export function useGetNotificationsSuspenseQuery(
  baseOptions?:
    Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetNotificationsQuery, GetNotificationsQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetNotificationsQuery | undefined, GetNotificationsQueryVariables>;
export function useGetNotificationsSuspenseQuery(
  baseOptions?:
    Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetNotificationsQuery, GetNotificationsQueryVariables>,
) {
  const options = baseOptions === Apollo.skipToken ? baseOptions : { ...defaultOptions, ...baseOptions };
  return Apollo.useSuspenseQuery<GetNotificationsQuery, GetNotificationsQueryVariables>(
    GetNotificationsDocument,
    options,
  );
}
export type GetNotificationsQueryHookResult = ReturnType<typeof useGetNotificationsQuery>;
export type GetNotificationsLazyQueryHookResult = ReturnType<typeof useGetNotificationsLazyQuery>;
export type GetNotificationsSuspenseQueryHookResult = ReturnType<typeof useGetNotificationsSuspenseQuery>;
export type GetNotificationsQueryResult = Apollo.QueryResult<GetNotificationsQuery, GetNotificationsQueryVariables>;
export const GetSiteNotificationsDocument = gql`
  query GetSiteNotifications($first: Int!) {
    site {
      id
      notifications(includeDismissed: false, first: $first) {
        totalCount
        nodes {
          ...Notification
        }
      }
    }
  }
  ${NotificationFragmentDoc}
`;

/**
 * __useGetSiteNotificationsQuery__
 *
 * To run a query within a React component, call `useGetSiteNotificationsQuery` and pass it any options that fit your needs.
 * When your component renders, `useGetSiteNotificationsQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useGetSiteNotificationsQuery({
 *   variables: {
 *      first: // value for 'first'
 *   },
 * });
 */
export function useGetSiteNotificationsQuery(
  baseOptions: Apollo.QueryHookOptions<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables> &
    ({ variables: GetSiteNotificationsQueryVariables; skip?: boolean } | { skip: boolean }),
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useQuery<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>(
    GetSiteNotificationsDocument,
    options,
  );
}
export function useGetSiteNotificationsLazyQuery(
  baseOptions?: Apollo.LazyQueryHookOptions<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useLazyQuery<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>(
    GetSiteNotificationsDocument,
    options,
  );
}
// @ts-ignore
export function useGetSiteNotificationsSuspenseQuery(
  baseOptions?: Apollo.SuspenseQueryHookOptions<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>;
export function useGetSiteNotificationsSuspenseQuery(
  baseOptions?:
    Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>,
): Apollo.UseSuspenseQueryResult<GetSiteNotificationsQuery | undefined, GetSiteNotificationsQueryVariables>;
export function useGetSiteNotificationsSuspenseQuery(
  baseOptions?:
    Apollo.SkipToken | Apollo.SuspenseQueryHookOptions<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>,
) {
  const options = baseOptions === Apollo.skipToken ? baseOptions : { ...defaultOptions, ...baseOptions };
  return Apollo.useSuspenseQuery<GetSiteNotificationsQuery, GetSiteNotificationsQueryVariables>(
    GetSiteNotificationsDocument,
    options,
  );
}
export type GetSiteNotificationsQueryHookResult = ReturnType<typeof useGetSiteNotificationsQuery>;
export type GetSiteNotificationsLazyQueryHookResult = ReturnType<typeof useGetSiteNotificationsLazyQuery>;
export type GetSiteNotificationsSuspenseQueryHookResult = ReturnType<typeof useGetSiteNotificationsSuspenseQuery>;
export type GetSiteNotificationsQueryResult = Apollo.QueryResult<
  GetSiteNotificationsQuery,
  GetSiteNotificationsQueryVariables
>;
export const RecordEventsDocument = gql`
  mutation RecordEvents($events: [TelemetryEventInput!]!) {
    telemetry {
      recordEvents(events: $events) {
        alwaysNil
      }
    }
  }
`;
export type RecordEventsMutationFn = Apollo.MutationFunction<RecordEventsMutation, RecordEventsMutationVariables>;

/**
 * __useRecordEventsMutation__
 *
 * To run a mutation, you first call `useRecordEventsMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `useRecordEventsMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [recordEventsMutation, { data, loading, error }] = useRecordEventsMutation({
 *   variables: {
 *      events: // value for 'events'
 *   },
 * });
 */
export function useRecordEventsMutation(
  baseOptions?: Apollo.MutationHookOptions<RecordEventsMutation, RecordEventsMutationVariables>,
) {
  const options = { ...defaultOptions, ...baseOptions };
  return Apollo.useMutation<RecordEventsMutation, RecordEventsMutationVariables>(RecordEventsDocument, options);
}
export type RecordEventsMutationHookResult = ReturnType<typeof useRecordEventsMutation>;
export type RecordEventsMutationResult = Apollo.MutationResult<RecordEventsMutation>;
export type RecordEventsMutationOptions = Apollo.BaseMutationOptions<
  RecordEventsMutation,
  RecordEventsMutationVariables
>;

export interface PossibleTypesResultData {
  possibleTypes: {
    [key: string]: string[];
  };
}
const result: PossibleTypesResultData = {
  possibleTypes: {
    BatchChangeAgent: ["HiddenBatchChangeAgent", "VisibleBatchChangeAgent"],
    BatchChangeAgentAttachment: [
      "BatchChangeAgentConversationReferenceBlock",
      "BatchChangeAgentDiffCommentBlock",
      "BatchChangeAgentFileBlock",
      "BatchChangeAgentImageBlock",
      "BatchChangeAgentWorkspaceReferenceBlock",
    ],
    BatchChangeAgentThreadEntry: [
      "BatchChangeAgentAssistantTextThreadEntry",
      "BatchChangeAgentCompactionThreadEntry",
      "BatchChangeAgentErrorThreadEntry",
      "BatchChangeAgentThinkingThreadEntry",
      "BatchChangeAgentToolCallThreadEntry",
      "BatchChangeAgentToolResultThreadEntry",
      "BatchChangeAgentUserMessageThreadEntry",
      "BatchChangeAgentUserSteerThreadEntry",
    ],
    BatchSpecWorkspace: ["HiddenBatchSpecWorkspace", "VisibleBatchSpecWorkspace"],
    ChangeRequestSignal: ["ChangeRequestSecurityScanSignal"],
    Changeset: ["ExternalChangeset", "HiddenExternalChangeset"],
    ChangesetApplyPreview: ["HiddenChangesetApplyPreview", "VisibleChangesetApplyPreview"],
    ChangesetDescription: ["ExistingChangesetReference", "GitBranchChangesetDescription"],
    ChangesetSpec: ["HiddenChangesetSpec", "VisibleChangesetSpec"],
    CodyContextResult: ["FileChunkContext"],
    CommitSigningConfiguration: ["GitHubApp"],
    CommitVerification: ["GitHubCommitVerification"],
    ComputeResult: ["ComputeMatchContext", "ComputeText"],
    Connection: [
      "AuthProviderWizardDraftConnection",
      "CompendiumCitedRepositoryConnection",
      "CompendiumConnection",
      "CompendiumEditionConnection",
      "CompendiumHistoryEventConnection",
      "InferenceProviderConnection",
      "InsightBackfillQueueItemConnection",
      "NewUsersConnection",
      "NotificationConnection",
      "OrgConnection",
      "PermissionsInfoRepositoriesConnection",
      "PermissionsInfoUsersConnection",
      "PermissionsSyncJobsConnection",
      "PromptTagsConnection",
      "PromptToTagsConnection",
      "PromptsConnection",
      "SavedSearchesConnection",
      "SiteConfigurationChangeConnection",
    ],
    DiffAnchoredThread: ["DeepSearchDiffAnchoredThread"],
    ExternalServiceAvailability: [
      "ExternalServiceAvailabilityUnknown",
      "ExternalServiceAvailable",
      "ExternalServiceUnavailable",
    ],
    FeatureFlag: ["FeatureFlagBoolean", "FeatureFlagRollout"],
    File2: ["BatchSpecWorkspaceFile", "GitBlob", "VirtualFile"],
    GenericSearchResultInterface: ["CommitSearchResult", "Repository"],
    GitNote: ["GenericGitNote"],
    GitRevSpec: ["GitObject", "GitRef", "GitRevSpecExpr"],
    GitTreeOrBlob: ["GitBlob", "GitTree"],
    HiddenApplyPreviewTargets: [
      "HiddenApplyPreviewTargetsAttach",
      "HiddenApplyPreviewTargetsDetach",
      "HiddenApplyPreviewTargetsUpdate",
    ],
    IncompleteDatapointAlert: ["GenericIncompleteDatapointAlert", "TimeoutDatapointAlert"],
    InferenceModelClassIncompatibility: [
      "InferenceModelCapabilityIncompatibility",
      "InferenceModelNativeToolIncompatibility",
      "InferenceModelOperationIncompatibility",
      "InferenceModelTokenLimitsIncompatibility",
    ],
    InferenceProvider: [
      "AWSBedrockInferenceProvider",
      "AnthropicCompatibleInferenceProvider",
      "AnthropicInferenceProvider",
      "GeminiEnterpriseAgentPlatformInferenceProvider",
      "OpenAICompatibleInferenceProvider",
      "OpenAIInferenceProvider",
      "XAIInferenceProvider",
    ],
    InferenceProviderAuthentication: [
      "InferenceProviderAPIKeyAuthentication",
      "InferenceProviderAWSAuthentication",
      "InferenceProviderAzureIdentityAuthentication",
      "InferenceProviderBearerAuthentication",
      "InferenceProviderCustomHeadersAuthentication",
      "InferenceProviderGoogleADCAuthentication",
      "InferenceProviderGoogleServiceAccountAuthentication",
      "InferenceProviderOAuthAuthentication",
    ],
    InsightDataSeriesDefinition: ["InventoryStatsDataSeriesDefinition", "SearchInsightDataSeriesDefinition"],
    InsightPresentation: ["LineChartInsightViewPresentation", "PieChartInsightViewPresentation"],
    InsightRepositoryDefinition: ["InsightRepositoryScope", "RepositorySearchScope"],
    InsightTimeScope: ["InsightIntervalTimeScope"],
    MonitorAction: ["MonitorEmail", "MonitorSlackWebhook", "MonitorWebhook"],
    MonitorTrigger: ["MonitorQuery"],
    Namespace: ["Org", "User"],
    Node: [
      "AWSBedrockInferenceProvider",
      "AccessRequest",
      "AccessToken",
      "AnthropicCompatibleInferenceProvider",
      "AnthropicInferenceProvider",
      "AttachedChangeset",
      "AuthProviderWizardDraft",
      "BackgroundJob",
      "BatchChange",
      "BatchChangeAgentThread",
      "BatchChangesCredential",
      "BatchChangesUserCredentialGitHubApp",
      "BatchSpec",
      "BatchSpecWorkspaceFile",
      "BulkOperation",
      "ChangesetEvent",
      "ChangesetHookEvent",
      "CodeGraphData",
      "CodeHost",
      "CodeIntelIndexingAgentRun",
      "CodeIntelligenceConfigurationPolicy",
      "Compendium",
      "CompendiumDiagramRequest",
      "CompendiumNote",
      "CompendiumThread",
      "Connector",
      "Entitlement",
      "ExecdSession",
      "Executor",
      "ExecutorSecret",
      "ExecutorSecretAccessLog",
      "ExternalAccount",
      "ExternalChangeset",
      "ExternalService",
      "ExternalServiceSyncJob",
      "GeminiEnterpriseAgentPlatformInferenceProvider",
      "GitCommit",
      "GitHubApp",
      "GitRef",
      "GitserverInstance",
      "HiddenBatchChangeAgent",
      "HiddenBatchSpecWorkspace",
      "HiddenChangesetSpec",
      "HiddenExternalChangeset",
      "IDPClient",
      "IndexedSearchInstance",
      "InsightView",
      "InsightsDashboard",
      "M2MCredential",
      "Monitor",
      "MonitorActionEvent",
      "MonitorEmail",
      "MonitorQuery",
      "MonitorSlackWebhook",
      "MonitorTriggerEvent",
      "MonitorWebhook",
      "Notification",
      "OpenAICompatibleInferenceProvider",
      "OpenAIInferenceProvider",
      "Org",
      "OrganizationInvitation",
      "OutOfBandMigration",
      "OutboundRequest",
      "OutboundWebhook",
      "Permission",
      "PermissionsSyncJob",
      "PreciseIndex",
      "Prompt",
      "PromptTag",
      "Repository",
      "Role",
      "SavedSearch",
      "SearchContext",
      "SearchJob",
      "Signal",
      "SignalProvider",
      "SiteConfigurationChange",
      "TextSearchIndexJob",
      "User",
      "UserConsentedIDPClient",
      "UserSession",
      "VisibleBatchChangeAgent",
      "VisibleBatchSpecWorkspace",
      "VisibleChangesetSpec",
      "Webhook",
      "WebhookLog",
      "WorkspaceCodeHost",
      "WorkspaceScope",
      "XAIInferenceProvider",
    ],
    Ownable: ["GitBlob"],
    Owner: ["Person", "Team"],
    OwnershipReason: ["CodeownersFileEntry"],
    PermissionsSyncJobSubject: ["Repository", "User"],
    RepositoryComparisonInterface: ["PreviewRepositoryComparison", "RepositoryComparison"],
    RepositoryRedirect: ["Redirect", "Repository"],
    SearchAggregationResult: [
      "ExhaustiveSearchAggregationResult",
      "NonExhaustiveSearchAggregationResult",
      "SearchAggregationNotAvailable",
    ],
    SearchResult: ["CommitSearchResult", "FileMatch", "Repository"],
    SettingsSubject: ["DefaultSettings", "Org", "Site", "User"],
    SlackWorkspaceResult: ["SlackConnectionError", "SlackTokenInactive", "SlackWorkspace"],
    StatusMessage: [
      "CloningProgress",
      "GitUpdatesDisabled",
      "GitserverDiskThresholdReached",
      "IndexingProgress",
      "NoRepositoriesDetected",
      "PendingAccessRequests",
      "SlackConfigurationError",
    ],
    TreeEntry: ["GitBlob", "GitTree"],
    Viewer: ["User", "Visitor"],
    VisibleApplyPreviewTargets: [
      "VisibleApplyPreviewTargetsAttach",
      "VisibleApplyPreviewTargetsDetach",
      "VisibleApplyPreviewTargetsUpdate",
    ],
    WebhookLogMessage: ["WebhookLogRequest", "WebhookLogResponse"],
    WorkspaceCodeHostDetails: ["WorkspaceBitbucketCloudDetails", "WorkspaceGitHubDetails", "WorkspaceGitLabDetails"],
  },
};
export default result;
