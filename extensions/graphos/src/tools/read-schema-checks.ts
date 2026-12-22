import { excerpt, preview, requireGraphRef } from "../ai-results";
import { CHECK_LIMIT, errorMessages, fetchCheckDetails, fetchChecks, taskName } from "../check-data";
import { withExistingGraphOSSignIn } from "../platform-api";
import { resultLink } from "../result-link";
import { splitRef, studioUrl } from "../variant";

type Input = {
  /** Exact graph ref, such as storefront@staging. */
  graphRef: string;
  /** Limit checks to this Git branch. Omit to search all branches. */
  branch?: string;
  /** Exact ID of a recent check to inspect. Omit to inspect the latest matching check. */
  checkId?: string;
  /** Select the latest failed check rather than the latest check. Omit if a check ID is provided. */
  failedOnly?: boolean;
};

/** Read recent schema checks and the available diagnostics for a selected failed check. Does not run checks. */
export default function tool({ graphRef, branch, checkId, failedOnly }: Input) {
  return withExistingGraphOSSignIn(async () => {
    const { graphId, variant } = splitRef(requireGraphRef(graphRef));
    const { checks } = await fetchChecks(graphId, variant, branch?.trim() ?? "");
    const recent = checks.toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const matching = failedOnly && !checkId ? recent.filter((check) => check.status === "FAILED") : recent;
    const check = checkId ? matching.find(({ id }) => id === checkId) : matching[0];
    if (checkId && !check) throw new Error(`Check not found among the latest ${CHECK_LIMIT} checks for this filter.`);
    const details = check?.status === "FAILED" ? (await fetchCheckDetails(graphRef, check.id)).tasks : [];
    return {
      graphRef,
      branch,
      studioUrl: studioUrl(graphRef),
      searchLimit: CHECK_LIMIT,
      recentChecks: excerpt(matching, 8, ({ id, createdAt, status, implementingServiceName }) => ({
        id,
        raycastUrl: resultLink("check", graphRef, id),
        createdAt,
        status,
        subgraph: implementingServiceName,
      })),
      selectedCheck: check && {
        id: check.id,
        raycastUrl: resultLink("check", graphRef, check.id),
        createdAt: check.createdAt,
        status: check.status,
        commit: check.gitContext?.commit,
        subgraph: check.implementingServiceName,
        tasks: excerpt(check.tasks, 15, (task) => {
          const result = details.find(({ id }) => id === task.id);
          return {
            type: taskName(task),
            status: task.status,
            lint: task.lint?.stats,
            operations: task.operations,
            diagnostics:
              result && task.status === "FAILED"
                ? excerpt(errorMessages(result), 5, (message) => preview(message))
                : undefined,
          };
        }),
      },
    };
  });
}
