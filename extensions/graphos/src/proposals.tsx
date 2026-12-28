import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { codeBlock } from "./markdown";
import { loadDetails, loadProposals } from "./proposal-data";
import { usePlatformList } from "./use-platform-list";
import { studioUrl } from "./variant";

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
                    target={<ProposalDetails graphRef={graphRef} proposalId={p.id} navigationTitle={p.displayName} />}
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

export function ProposalDetails({
  graphRef,
  proposalId,
  navigationTitle,
}: {
  graphRef: string;
  proposalId: string;
  navigationTitle?: string;
}) {
  const { data, isLoading, errorView } = usePlatformList(loadDetails, [graphRef, proposalId], "Couldn't load proposal");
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
  if (!navigationTitle) sections.unshift(codeBlock(`${data.displayName} · ${graphRef}`));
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
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      markdown={sections.join("\n\n")}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Variant in Studio" url={studioUrl(graphRef)} />
          <Action.CopyToClipboard title="Copy Proposal ID" content={proposalId} />
        </ActionPanel>
      }
    />
  );
}
