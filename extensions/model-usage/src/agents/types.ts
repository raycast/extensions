import type { Image } from "@raycast/api";

import type { RefreshOutcome } from "./usage-cache.ts";
import type { UsageCardRow } from "./usage-card.ts";

export type AgentId =
  | "antigravity"
  | "claude"
  | "codex"
  | "copilot"
  | "cursor"
  | "devin"
  | "muse"
  | "ollama"
  | "opencode-go"
  | "openrouter";

/** Epoch milliseconds. */
type Timestamp = number;

/** The only credential state worth flagging: the saved numbers may belong to another account. */
type CredentialStatus = "unverified";

/** Refetches, skipping the cache; resolves with what the refresh found. */
type Revalidate = () => Promise<RefreshOutcome>;

/** A failure that was shown instead of replacing the last good numbers. */
interface HeldBackFailure {
  type: string;
  message: string;
}

export interface AgentDefinition {
  id: AgentId;
  name: string;
  description: string;
  /** Where the user manages the account or key, when the provider has such a page. */
  settingsUrl?: string;
}

export interface UsageState<TUsage, TError> {
  isLoading: boolean;
  usage: TUsage | null;
  error: TError | null;
  /** Extra card rows (local activity and the like) drawn below the provider's own. */
  insights?: Array<UsageCardRow>;
  /** Set when the saved numbers couldn't be tied to the signed-in account. */
  credentialStatus?: CredentialStatus;
  /** When the numbers on screen were fetched. */
  lastFetchedAt?: Timestamp;
  /** A rate limit or network error that kept earlier numbers, dated `lastFetchedAt`. */
  heldBack?: HeldBackFailure;
  revalidate: Revalidate;
}

/** The right-hand text of a list row or menu-bar item. */
export interface Accessory {
  text: string;
  tooltip?: string;
  icon?: Image.ImageLike;
}
