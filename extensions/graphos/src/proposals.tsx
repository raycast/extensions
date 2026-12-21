import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { codeBlock } from "./markdown";
import { queryPlatformApi } from "./platform-api";
import { usePlatformList } from "./use-platform-list";
import { splitRef, studioUrl } from "./variant";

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

async function loadProposals(graphRef: string) {
  const { graph } = await queryPlatformApi<{
    graph: { proposals: { totalCount: number; proposals: Proposal[] } } | null;
  }>(PROPOSALS, splitRef(graphRef));
  if (!graph) throw new Error("Graph not found or access denied.");
  return graph.proposals;
}

export function Proposals({ graphRef }: { graphRef: string }) {
  const { data, isLoading, errorView, revalidate } = usePlatformList(
    loadProposals,
    [graphRef],
    "Couldn't load proposals",
  );
  if (errorView) return errorView;
  const refresh = <Action title="Refresh Proposals" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />;
  return (
    <List navigationTitle={graphRef} isLoading={isLoading} searchBarPlaceholder="Search proposals by name or status">
      {data && (
        <List.EmptyView
          title={data.totalCount ? "No matching proposals" : "No proposals for this source variant"}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      )}
      {data && (
        <List.Section title="Proposals" subtitle={`${data.proposals.length} of ${data.totalCount}`}>
          {data.proposals.map((p) => (
            <List.Item
              key={p.id}
              title={p.displayName}
              keywords={[p.status, p.id]}
              accessories={[{ tag: p.status }, { date: new Date(p.updatedAt) }]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="View Reviews and Revisions"
                    icon={Icon.List}
                    target={<ProposalDetails graphRef={graphRef} proposal={p} />}
                  />
                  {refresh}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

async function loadDetails(id: string) {
  const { proposal } = await queryPlatformApi<{ proposal: Details | null }>(PROPOSAL_DETAILS, { id });
  if (!proposal) throw new Error("Proposal not found or access denied.");
  return proposal;
}

function ProposalDetails({ graphRef, proposal }: { graphRef: string; proposal: Proposal }) {
  const { data, isLoading, errorView } = usePlatformList(loadDetails, [proposal.id], "Couldn't load proposal");
  if (errorView) return errorView;
  if (!data) return <Detail isLoading />;
  const {
    revisionHistory: { revisions, totalCount },
    reviews,
    latestRevision,
  } = data;
  const sections = [
    codeBlock(data.description || "No description"),
    `### Revisions (${revisions.length} of ${totalCount})`,
  ];
  for (const r of revisions) {
    const decisions = reviews
      .filter((v) => v.revision?.id === r.id && !v.isDismissed)
      .map((v) => (v.createdBy?.name ?? "Unknown") + ": " + v.decision.replaceAll("_", " "));
    sections.push(
      "**" + (r.id === latestRevision.id ? "Latest · " : "") + new Date(r.createdAt).toLocaleString() + "**",
      codeBlock(
        [r.createdBy?.name ?? "Unknown", r.summary, ...(decisions.length ? decisions : ["No active reviews"])].join(
          "\n",
        ),
      ),
    );
  }
  return (
    <Detail
      navigationTitle={proposal.displayName}
      isLoading={isLoading}
      markdown={sections.join("\n\n")}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Variant in Studio" url={studioUrl(graphRef)} />
          <Action.CopyToClipboard title="Copy Proposal ID" content={proposal.id} />
        </ActionPanel>
      }
    />
  );
}
