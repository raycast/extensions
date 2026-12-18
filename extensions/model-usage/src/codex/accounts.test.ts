import assert from "node:assert/strict";
import test from "node:test";

import { buildCodexAccountCandidates } from "./accounts.ts";
import type { CodexOAuthAccount } from "./auth.ts";

const discoveredAccount: CodexOAuthAccount = {
  id: "codex-active",
  label: "Active",
  token: "active-token",
  accountId: "acct_active",
  userId: "user_active",
  source: "active",
  authFilePath: "/tmp/.codex/auth.json",
};

test("buildCodexAccountCandidates lets discovered Codex entries without account IDs fetch their default account", () => {
  const discoveredWithoutAccountId: CodexOAuthAccount = {
    id: "codex-active-missing-account",
    label: "Active",
    token: "active-token-no-account",
    accountId: null,
    userId: null,
    source: "active",
    authFilePath: "/tmp/.codex/auth.json",
  };

  const candidates = buildCodexAccountCandidates([discoveredWithoutAccountId]);

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].id, "codex-active-missing-account");
  assert.equal(candidates[0].accountId, null);
});

test("buildCodexAccountCandidates dedupes discovered accounts that share an OAuth credential across homes", () => {
  const aliasedHomeAccount: CodexOAuthAccount = {
    id: "codex-home-0-codex-active",
    label: "Active",
    token: "active-token",
    accountId: "acct_active",
    userId: "user_active",
    source: "active",
    authFilePath: "/tmp/.codex-alias/auth.json",
  };
  const refreshedTokenSameIdentity: CodexOAuthAccount = {
    id: "codex-home-1-codex-active",
    label: "Active",
    token: "refreshed-token",
    accountId: "acct_active",
    userId: "user_active",
    source: "active",
    authFilePath: "/tmp/.codex-other/auth.json",
  };
  const distinctUserSameAccount: CodexOAuthAccount = {
    id: "codex-home-2-codex-other",
    label: "Other User",
    token: "other-user-token",
    accountId: "acct_active",
    userId: "user_other",
    source: "stored",
    authFilePath: "/tmp/.codex-other/accounts/other.auth.json",
  };

  const candidates = buildCodexAccountCandidates([
    discoveredAccount,
    aliasedHomeAccount,
    refreshedTokenSameIdentity,
    distinctUserSameAccount,
  ]);

  assert.deepEqual(
    candidates.map((candidate) => ({ id: candidate.id, token: candidate.token })),
    [
      { id: "codex-active", token: "active-token" },
      { id: "codex-home-2-codex-other", token: "other-user-token" },
    ],
  );
});
