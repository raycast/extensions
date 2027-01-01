import { withToolOrg } from "../lib/ai-tools";
import { getSetupChanges } from "../lib/org-health";

type Input = {
  /** How many days back to look, counting today. Default 7, at most 180. */
  days?: number;
  /** Set to true to include changes Salesforce made itself, such as release updates. Off by default. */
  includeSalesforceChanges?: boolean;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Recent Setup changes from the Setup Audit Trail: who changed what and when (page layouts, fields, flows,
 * permissions, users and so on), newest first, up to 100. Use it for "who changed X?" or "what changed this week?".
 */
export default async function tool(input: Input = {}) {
  return withToolOrg(input.org, async (org) => {
    const changes = await getSetupChanges(org.target, {
      days: input.days,
      limit: 100,
      includeSalesforceChanges: input.includeSalesforceChanges,
    });
    return { days: input.days ?? 7, changeCount: changes.length, changes };
  });
}
