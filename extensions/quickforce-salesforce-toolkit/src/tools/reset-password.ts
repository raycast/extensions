import { Action, Tool } from "@raycast/api";
import { orgConfirmationValue, resolveOneUser, resolveWriteTarget } from "../lib/ai-tools";
import { resetUserPassword } from "../lib/sfdx";
import { getCurrentUserId } from "../lib/widget-org";

type Input = {
  /** The user's ID, username, email or name. An ID from find-users is the most exact. */
  user: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

async function plan(input: Input) {
  const target = await resolveWriteTarget(input.org);
  const user = await resolveOneUser(target.org.target, input.user);
  const selfId = await getCurrentUserId(target.org.target, target.org.org.username);
  if (user.Id.slice(0, 15) === selfId.slice(0, 15)) throw new Error("You can't reset your own password here.");
  if (!user.IsActive) throw new Error(`${user.Name} is inactive, so their password can't be reset.`);
  return { target, user };
}

/** Shown before the tool runs. Never skipped. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  try {
    const { target, user } = await plan(input);
    if (target.blockedReason) return { message: `This can't run: ${target.blockedReason}` };
    return {
      style: Action.Style.Destructive,
      message: `Reset ${user.Name}'s password? Salesforce emails them a link to set a new one, and their current password stops working.`,
      info: [
        { name: "Org", value: orgConfirmationValue(target) },
        { name: "User", value: `${user.Name} (${user.Username})` },
        { name: "Email", value: user.Email },
      ],
    };
  } catch (error) {
    return { message: `This will fail: ${error instanceof Error ? error.message : String(error)}` };
  }
};

/**
 * Reset a Salesforce user's password, like Setup's Reset Password button: their current password stops working and
 * Salesforce emails them a link to set a new one. The user confirms first. Changes to production orgs are off
 * unless the user allowed them.
 */
export default async function tool(input: Input) {
  const { target, user } = await plan(input);
  if (target.blockedReason) throw new Error(target.blockedReason);
  await resetUserPassword(user.Id, target.org.target);
  return {
    org: target.org.label,
    orgType: target.orgType,
    user: user.Name,
    result: "Salesforce emailed them a link to set a new password. Their old password no longer works.",
  };
}
