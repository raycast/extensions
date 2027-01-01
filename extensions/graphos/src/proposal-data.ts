import { queryPlatformApi } from "./platform-api";
import { splitRef } from "./variant";

const PROPOSALS = /* GraphQL */ `
  query Proposals($graphId: ID!, $variant: String!) {
    me {
      __typename
    }
    graph(id: $graphId) {
      proposals(filterBy: { sourceVariants: [$variant] }, limit: 25, offset: 0) {
        totalCount
        proposals {
          id
          displayName
          status
          updatedAt
        }
      }
    }
  }
`;
const PROPOSAL_DETAILS = /* GraphQL */ `
  query ProposalDetails($id: ID!) {
    me {
      __typename
    }
    proposal(id: $id) {
      displayName
      sourceVariant {
        id
      }
      description
      reviews {
        decision
        isDismissed
        createdBy {
          name
        }
        revision {
          id
        }
      }
      latestRevision {
        id
      }
      revisionHistory(limit: 20, offset: 0, orderBy: CREATED_DESC) {
        totalCount
        revisions {
          id
          summary
          createdAt
          createdBy {
            name
          }
        }
      }
    }
  }
`;

type Proposal = { id: string; displayName: string; status: string; updatedAt: string };
type Details = {
  displayName: string;
  sourceVariant: { id: string };
  description: string;
  latestRevision: { id: string };
  reviews: {
    createdBy: { name: string } | null;
    decision: string;
    isDismissed: boolean;
    revision: { id: string } | null;
  }[];
  revisionHistory: {
    totalCount: number;
    revisions: { id: string; summary: string; createdAt: string; createdBy: { name: string } | null }[];
  };
};

export async function loadProposals(graphRef: string) {
  const { graph } = await queryPlatformApi<{
    graph: { proposals: { totalCount: number; proposals: Proposal[] } } | null;
  }>(PROPOSALS, splitRef(graphRef));
  if (!graph) throw new Error("Graph not found or access denied.");
  return graph.proposals;
}

export async function loadDetails(graphRef: string, id: string) {
  const { proposal } = await queryPlatformApi<{ proposal: Details | null }>(PROPOSAL_DETAILS, { id });
  if (proposal?.sourceVariant.id !== graphRef) {
    throw new Error("Proposal not found for this variant or access denied.");
  }
  return proposal;
}
