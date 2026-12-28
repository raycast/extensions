import { excerpt, preview, requireGraphRef } from "../ai-results";
import { withExistingGraphOSSignIn } from "../platform-api";
import { resultLink } from "../result-link";
import { loadDetails, loadProposals } from "../proposal-data";
import { studioUrl } from "../variant";

type Input = {
  /** Exact graph ref for the proposal source variant, such as storefront@staging. */
  graphRef: string;
  /** Exact ID from the list of recent proposals for this variant, to read its details. */
  proposalId?: string;
};

/** List recent schema proposals for a source variant, including status. With an ID, read its latest revision and active reviews. */
export default function tool({ graphRef, proposalId }: Input) {
  return withExistingGraphOSSignIn(async () => {
    const { proposals, totalCount } = await loadProposals(requireGraphRef(graphRef));
    const proposal = proposalId ? proposals.find(({ id }) => id === proposalId) : undefined;
    if (proposalId && !proposal)
      throw new Error("Proposal not found among the latest 25 proposals for this source variant.");
    const details = proposal ? await loadDetails(graphRef, proposal.id) : undefined;
    return {
      graphRef,
      studioUrl: studioUrl(graphRef),
      totalCount,
      proposals: excerpt(proposals, 15, (item) => ({ ...item, raycastUrl: resultLink("proposal", graphRef, item.id) })),
      selectedProposal: proposal &&
        details && {
          ...proposal,
          raycastUrl: resultLink("proposal", graphRef, proposal.id),
          description: preview(details.description),
          latestRevisionId: details.latestRevision.id,
          revisions: excerpt(details.revisionHistory.revisions, 5, ({ id, summary, createdAt }) => ({
            id,
            summary: preview(summary),
            createdAt,
          })),
          revisionTotal: details.revisionHistory.totalCount,
          activeReviews: excerpt(
            details.reviews.filter((review) => !review.isDismissed),
            10,
            ({ decision, revision }) => ({
              decision,
              revisionId: revision?.id,
            }),
          ),
        },
    };
  });
}
