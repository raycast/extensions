import { withToolOrg } from "../lib/ai-tools";
import { ApexJobsAccessError, getFailedApexJobs } from "../lib/org-health";

type Input = {
  /** How many hours back to look. Default 24, at most 720 (30 days). */
  hours?: number;
  /** Org alias, username or label from list-orgs. Leave empty for the user's default org. */
  org?: string;
};

/**
 * Async Apex jobs (batch, queueable, future, scheduled) that failed or finished with errors, newest first, with
 * the Apex class, error count and Salesforce's error message.
 */
export default async function tool(input: Input = {}) {
  const hours = Math.max(1, Math.min(720, Math.round(input.hours ?? 24)));
  return withToolOrg(input.org, async (org) => {
    try {
      const jobs = await getFailedApexJobs(org.target, { hours, limit: 50 });
      return { hours, failedJobCount: jobs.length, jobs };
    } catch (error) {
      if (error instanceof ApexJobsAccessError) {
        throw new Error("This user can't read Apex jobs. It needs the View Setup and Configuration permission.");
      }
      throw error;
    }
  });
}
