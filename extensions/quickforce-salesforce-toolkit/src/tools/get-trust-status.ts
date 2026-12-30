import { toolErrorMessage } from "../lib/ai-tools";
import { getOrgTrustAlerts } from "../lib/org-health";
import { trustInstanceUrl } from "../lib/trust";
import { resolveWidgetOrg } from "../lib/widget-org";

type Input = {
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Whether Salesforce reports an incident or maintenance for the org's instance (from status.salesforce.com):
 * active incidents, maintenance under way, and maintenance starting within 48 hours. An empty list means
 * Salesforce reports nothing for the instance. Works even when the org itself can't be reached.
 */
export default async function tool(input: Input = {}) {
  // No connection up front: during an outage the org is down but Trust still answers, using the instance
  // name cached for a week.
  let org;
  try {
    org = await resolveWidgetOrg(input.org);
  } catch (error) {
    throw new Error(toolErrorMessage(error, input.org));
  }
  const { instanceName, alerts, trustError } = await getOrgTrustAlerts(org.target, org.org.username);
  if (!instanceName) {
    throw new Error(`Couldn't find the Salesforce instance for org "${org.label}", so Trust couldn't be checked.`);
  }
  if (trustError) {
    throw new Error(
      `Couldn't reach status.salesforce.com to check ${instanceName}, so Salesforce's status is unknown (not all clear). Check ${trustInstanceUrl(instanceName)}.`,
    );
  }
  return {
    org: org.label,
    username: org.org.username,
    instance: instanceName,
    trustPage: trustInstanceUrl(instanceName),
    alerts,
  };
}
