import type { ClaudeAccountIdentity } from "../claude/types.ts";
import type { ClinePassCredential, ClinePassUsage } from "../clinepass/types.ts";
import { hashAuthKey } from "./usage-cache.ts";

export function claudeAccountKey({ identity, id }: { identity: ClaudeAccountIdentity | null; id: string }): string {
  const user = identity?.accountUuid ?? identity?.email;
  if (!user) return id;
  const organization = identity?.organizationUuid ?? identity?.organizationName;
  return `claude:${hashAuthKey(JSON.stringify([user, organization]))}`;
}

export function clinePassAccountKey(
  account: Pick<ClinePassCredential, "source" | "id" | "userId">,
  usage: Pick<ClinePassUsage, "userId"> | null,
): string {
  if (account.source === "manual") return account.id;
  // An expired local credential can fall back to a different file login.
  const userId = usage?.userId || account.userId;
  return userId ? `cline:${hashAuthKey(userId)}` : account.id;
}
