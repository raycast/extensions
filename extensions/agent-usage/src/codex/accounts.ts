import type { AccountEntry } from "../accounts/types.ts";
import { hashAuthKey } from "../agents/usage-cache.ts";
import { getCodexAccountDedupeKeys, type CodexOAuthAccount } from "./auth.ts";

export type CodexAccountCandidateSource = "codex-home" | "manual";

export interface CodexAccountCandidate {
  id: string;
  label: string;
  token: string;
  accountId: string | null;
  userId?: string | null;
  source: CodexAccountCandidateSource;
  needsAccountId: boolean;
}

// Keep the original key first so existing selections still match. The account
// alias survives a switch to manual credentials or a newly discovered user ID.
export function codexAccountKey(account: CodexAccountCandidate): string {
  const exact =
    account.source === "manual" || (!account.userId && !account.accountId)
      ? account.id
      : `oauth:${hashAuthKey(JSON.stringify([account.userId, account.accountId]))}`;
  if (!account.accountId) return exact;
  return `${exact}|${hashAuthKey(account.accountId)}|${account.userId ? "user" : "unknown"}`;
}

export function resolveCodexAccountKey(saved: string, keys: readonly string[]): string {
  if (keys.includes(saved)) return saved;
  const [, alias, identity] = saved.split("|");
  if (!alias) return keys.find((key) => key.startsWith(`${saved}|`)) ?? saved;

  // Several team members can share an account. Never substitute a different
  // known user or infer a user from an ambiguous account ID.
  const matches = keys.filter((key) => key.split("|")[1] === alias);
  if (matches.length !== 1 || (identity === "user" && matches[0].endsWith("|user"))) return saved;
  return matches[0];
}

export function buildCodexAccountCandidates(
  discoveredAccounts: CodexOAuthAccount[],
  manualAccounts: AccountEntry[],
): CodexAccountCandidate[] {
  const candidates: CodexAccountCandidate[] = [];
  const seenTokens = new Set<string>();
  const seenAccountIds = new Set<string>();
  const seenDiscoveredCredentials = new Set<string>();
  // Candidates added without an account ID, keyed by token. A later entry that
  // supplies an explicit account ID for the same token enriches one of these
  // rather than adding a redundant token-default entry.
  const tokenDefaultCandidate = new Map<string, CodexAccountCandidate>();

  const registerCandidate = (candidate: CodexAccountCandidate): void => {
    candidates.push(candidate);
    seenTokens.add(candidate.token);
    if (candidate.accountId) {
      seenAccountIds.add(candidate.accountId);
    } else {
      tokenDefaultCandidate.set(candidate.token, candidate);
    }
  };

  for (const account of discoveredAccounts) {
    // Additional CODEX_HOME entries can alias the default home or repeat the same
    // OAuth credential under a different discovered ID — keep the first only.
    const dedupeKeys = getCodexAccountDedupeKeys(account);
    if (dedupeKeys.some((key) => seenDiscoveredCredentials.has(key))) {
      continue;
    }
    for (const key of dedupeKeys) {
      seenDiscoveredCredentials.add(key);
    }

    registerCandidate({
      id: account.id,
      label: account.label,
      token: account.token,
      accountId: account.accountId?.trim() || null,
      userId: account.userId,
      source: "codex-home",
      // Discovered OAuth tokens can fetch their default account even without an
      // explicit account ID (matching the single-account useCodexUsage path).
      needsAccountId: false,
    });
  }

  for (const account of manualAccounts) {
    const accountId = account.accountId?.trim() || null;

    if (accountId) {
      // The (token, account ID) pair determines the usage the API returns, so an
      // account ID already represented — even via a different token — is a true
      // duplicate. Distinct account IDs on the same token are separate accounts
      // and must each be kept.
      if (seenAccountIds.has(accountId)) {
        continue;
      }

      const tokenDefault = tokenDefaultCandidate.get(account.token);
      if (tokenDefault) {
        // Enrich a same-token candidate that was added without an account ID
        // instead of adding a redundant entry; the configured account would
        // otherwise be lost and the fetch would use the token's default account.
        tokenDefault.accountId = accountId;
        seenAccountIds.add(accountId);
        tokenDefaultCandidate.delete(account.token);
        continue;
      }
    } else if (seenTokens.has(account.token)) {
      // No account ID to distinguish it and the token is already represented.
      continue;
    }

    registerCandidate({
      id: account.id,
      label: account.label,
      token: account.token,
      accountId,
      source: "manual",
      needsAccountId: !accountId,
    });
  }

  return candidates;
}
