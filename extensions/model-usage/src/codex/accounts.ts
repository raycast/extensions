import { getCodexAccountDedupeKeys, type CodexOAuthAccount } from "./auth.ts";

/** A Codex sign-in as the accounts hook sees it. */
export type CodexAccountCandidate = Pick<CodexOAuthAccount, "id" | "label" | "token" | "accountId"> &
  Partial<Pick<CodexOAuthAccount, "userId" | "authFilePath">> & { source: "codex-home" };

/**
 * One candidate per distinct sign-in across all CODEX_HOME folders. Extra homes can alias the
 * default one, or hold the same sign-in under another id; the first occurrence wins. A sign-in
 * without a workspace id is kept and fetches its default workspace.
 */
export function buildCodexAccountCandidates(discovered: CodexOAuthAccount[]): CodexAccountCandidate[] {
  const claimed = new Set<string>();
  const unique = discovered.filter((account) => {
    const keys = getCodexAccountDedupeKeys(account);
    const repeat = keys.some((key) => claimed.has(key));
    if (!repeat) keys.forEach((key) => claimed.add(key));
    return !repeat;
  });

  return unique.map(({ id, label, token, accountId, userId, authFilePath }) => {
    const workspace = accountId?.trim() || null;
    return { id, label, token, accountId: workspace, userId, authFilePath, source: "codex-home" };
  });
}
