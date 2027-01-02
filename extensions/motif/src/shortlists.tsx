import { Action, ActionPanel, Icon, LaunchProps, List } from "@raycast/api";
import { EmptyState } from "./components/EmptyState";
import { RejectAction, ShortlistSection } from "./components/ShortlistActions";
import { ShortlistView } from "./components/ShortlistView";
import { useMotif } from "./lib/cli";
import { LIST_PROPOSALS, authorOf, pickedItem, statusTag, titleOf } from "./lib/shortlists";
import type { Shortlist } from "./lib/types";

export default function Command({ arguments: args }: LaunchProps<{ arguments: Arguments.Shortlists }>) {
  const id = Number(args.id?.replace("#", ""));
  return Number.isInteger(id) && id > 0 ? <ShortlistView id={id} isRoot /> : <Shortlists />;
}

function Shortlists() {
  const { data, isLoading, error, revalidate } = useMotif<Shortlist[]>(LIST_PROPOSALS);
  const shortlists = error ? [] : (data ?? []);
  const waiting = shortlists.filter((shortlist) => shortlist.status === "pending");
  const decided = shortlists.filter((shortlist) => shortlist.status !== "pending");
  const row = (shortlist: Shortlist) => <Row key={shortlist.id} shortlist={shortlist} onChange={revalidate} />;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter by task or component">
      {!isLoading && shortlists.length === 0 && (
        <EmptyState
          as={List.EmptyView}
          error={error}
          onRetry={revalidate}
          icon={Icon.List}
          title="No Shortlists Yet"
          description="Ask your coding agent to propose components with motif. Its options wait here for you to pick from."
        />
      )}
      <List.Section title="Waiting for You" subtitle={String(waiting.length)}>
        {waiting.map(row)}
      </List.Section>
      <List.Section title="Decided" subtitle={String(decided.length)}>
        {decided.map(row)}
      </List.Section>
    </List>
  );
}

function Row({ shortlist, onChange }: { shortlist: Shortlist; onChange: () => void }) {
  const picked = pickedItem(shortlist);
  const isWaiting = shortlist.status === "pending";
  return (
    <List.Item
      icon={isWaiting ? Icon.Bell : Icon.List}
      title={titleOf(shortlist)}
      subtitle={picked ? `→ ${picked.name}` : `${shortlist.items.length} options`}
      keywords={[String(shortlist.id), ...shortlist.items.map((item) => item.name)]}
      accessories={[
        { text: authorOf(shortlist) },
        // The section already says that these wait.
        ...(isWaiting ? [] : [{ tag: statusTag(shortlist) }]),
        {
          date: new Date(shortlist.decidedAt ?? shortlist.createdAt),
          tooltip: shortlist.decidedAt ? "Decided" : "Proposed",
        },
      ]}
      actions={
        <ActionPanel title={titleOf(shortlist)}>
          <ActionPanel.Section>
            <Action.Push
              title={isWaiting ? "Compare Options" : "Show Options"}
              icon={Icon.AppWindowGrid3x3}
              target={<ShortlistView id={shortlist.id} loaded={shortlist} onChange={onChange} />}
            />
            {isWaiting && <RejectAction shortlist={shortlist} onDecided={onChange} />}
          </ActionPanel.Section>
          <ShortlistSection shortlist={shortlist} onRefresh={onChange} onRemoved={onChange} />
        </ActionPanel>
      }
    />
  );
}
