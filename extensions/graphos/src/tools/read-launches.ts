import { excerpt, preview, requireGraphRef } from "../ai-results";
import { changes, history, launchDetails } from "../launch-data";
import { withExistingGraphOSSignIn } from "../platform-api";
import { resultLink } from "../result-link";
import { studioUrl } from "../variant";

type Input = {
  /** Exact graph ref, such as storefront@staging. */
  graphRef: string;
  /** Exact launch ID from GraphOS. Omit to inspect the latest matching launch. */
  launchId?: string;
  /** Select the latest failed launch rather than the latest launch. Omit if a launch ID is provided. */
  failedOnly?: boolean;
};

/** Read recent launches and inspect build errors or schema changes for one launch. */
export default function tool({ graphRef, launchId, failedOnly }: Input) {
  return withExistingGraphOSSignIn(async () => {
    requireGraphRef(graphRef);
    const recent = (await history(graphRef)).filter(
      ({ status }) => launchId || !failedOnly || status === "LAUNCH_FAILED",
    );
    const id = launchId || recent[0]?.id;
    const selected = id ? await launchDetails(graphRef, id) : undefined;
    const publication = id && selected?.publication ? await changes(graphRef, id) : null;
    const build = selected?.build?.result;
    return {
      graphRef,
      studioUrl: studioUrl(graphRef),
      searchLimit: 25,
      recentLaunches: excerpt(recent, 8, ({ subgraphChanges, ...summary }) => ({
        ...summary,
        raycastUrl: resultLink("launch", graphRef, summary.id),
        subgraphChanges: subgraphChanges && excerpt(subgraphChanges, 10, (change) => change),
      })),
      selectedLaunch: selected && {
        id: selected.id,
        raycastUrl: resultLink("launch", graphRef, selected.id),
        status: selected.status,
        isPublished: selected.isPublished,
        publishedAt: selected.publication?.publishedAt,
        buildErrors:
          build?.__typename === "BuildFailure"
            ? excerpt(build.errorMessages, 8, ({ code, message }) => ({ code, message: preview(message) }))
            : undefined,
        schemaChanges: publication?.diffToPrevious
          ? excerpt(publication.diffToPrevious.changes, 12, ({ description, ...change }) => ({
              ...change,
              description: preview(description),
            }))
          : undefined,
      },
    };
  });
}
