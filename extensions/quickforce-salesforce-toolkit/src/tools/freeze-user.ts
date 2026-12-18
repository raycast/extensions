import { Tool } from "@raycast/api";
import { orgConfirmationValue, resolveOneUser, resolveWriteTarget } from "../lib/ai-tools";
import { toggleUserFreeze } from "../lib/sfdx";
import { getCurrentUserId } from "../lib/widget-org";

type Input = {
  /** The user's ID, username, email or name. An ID from find-users is the most exact. */
  user: string;
  /** true to freeze the user (they can't log in), false to unfreeze them. */
  freeze: boolean;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

async function plan(input: Input) {
  const target = await resolveWriteTarget(input.org);
  const user = await resolveOneUser(target.org.target, input.user);
  const selfId = await getCurrentUserId(target.org.target, target.org.org.username);
  if (user.Id.slice(0, 15) === selfId.slice(0, 15)) throw new Error("You can't freeze or unfreeze yourself.");
  const login = await target.conn.query<{ IsFrozen: boolean }>(
    `SELECT IsFrozen FROM UserLogin WHERE UserId = '${user.Id}' LIMIT 1`,
  );
  const isFrozen = login.records[0]?.IsFrozen;
  if (isFrozen === undefined) throw new Error(`Couldn't read ${user.Name}'s login status.`);
  return { target, user, isFrozen };
}

/** Shown before the tool runs. Never skipped. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  try {
    const { target, user, isFrozen } = await plan(input);
    if (target.blockedReason) return { message: `This can't run: ${target.blockedReason}` };
    if (isFrozen === input.freeze) {
      return { message: `${user.Name} is already ${isFrozen ? "frozen" : "not frozen"}. Nothing will change.` };
    }
    return {
      message: `${input.freeze ? "Freeze" : "Unfreeze"} ${user.Name} in ${target.org.label}?`,
      info: [
        { name: "Org", value: orgConfirmationValue(target) },
        { name: "User", value: `${user.Name} (${user.Username})` },
        { name: "Now", value: isFrozen ? "Frozen" : "Can log in" },
        { name: "After", value: input.freeze ? "Frozen: can't log in" : "Can log in" },
      ],
    };
  } catch (error) {
    return { message: `This will fail: ${error instanceof Error ? error.message : String(error)}` };
  }
};

/**
 * Freeze a Salesforce user so they can't log in (without deactivating them), or unfreeze them. The user confirms
 * first. Changes to production orgs are off unless the user allowed them.
 */
export default async function tool(input: Input) {
  const { target, user, isFrozen } = await plan(input);
  if (target.blockedReason) throw new Error(target.blockedReason);
  if (isFrozen === input.freeze) {
    return { org: target.org.label, user: user.Name, frozen: isFrozen, changed: false };
  }
  const frozen = await toggleUserFreeze(user.Id, isFrozen, target.org.target);
  return { org: target.org.label, orgType: target.orgType, user: user.Name, frozen, changed: true };
}
