import { withToolOrg } from "../lib/ai-tools";
import { getOrgLimits } from "../lib/sfdx";

type Input = {
  /** Optional words to narrow the list, such as "api", "storage", "email" or "async". */
  filter?: string;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * The org's limits (daily API requests, data and file storage in MB, async Apex executions, emails and more) as
 * used, max and percent used, most used first.
 */
export default async function tool(input: Input = {}) {
  return withToolOrg(input.org, async (org) => {
    const { limits } = await getOrgLimits(org.target);
    const words = (input.filter ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const rows = Object.values(limits)
      .filter((l) => l.max > 0)
      .filter((l) => words.length === 0 || words.some((w) => l.name.toLowerCase().includes(w)))
      .map((l) => {
        const used = Math.max(0, l.max - l.remaining);
        return { name: l.name, used, max: l.max, percentUsed: Math.round((used / l.max) * 1000) / 10 };
      })
      .sort((a, b) => b.percentUsed - a.percentUsed);
    return { limits: rows };
  });
}
