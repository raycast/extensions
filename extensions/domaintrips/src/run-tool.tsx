import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import ToolForm from "./components/ToolForm";
import { loadTools, ToolInfo } from "./lib/api";

const SHORT_NAMES = new Set(["dns", "seo", "ssl", "ip"]);

function groupTitle(group: string): string {
  if (SHORT_NAMES.has(group)) return group.toUpperCase();
  return group.charAt(0).toUpperCase() + group.slice(1);
}

function byGroup(tools: ToolInfo[]): [string, ToolInfo[]][] {
  const groups = new Map<string, ToolInfo[]>();
  for (const tool of tools) {
    groups.set(tool.group, [...(groups.get(tool.group) ?? []), tool]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadTools, [], { keepPreviousData: true });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search DomainTrips tools">
      {error && !data?.length ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Tools"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : null}
      {byGroup(data ?? []).map(([group, tools]) => (
        <List.Section key={group} title={groupTitle(group)}>
          {tools.map((tool) => (
            <List.Item
              key={tool.slug}
              title={tool.name}
              subtitle={tool.description}
              keywords={[tool.slug, group]}
              accessories={tool.cost ? [{ text: tool.cost }] : []}
              actions={
                <ActionPanel>
                  <Action.Push title="Run Tool" icon={Icon.Play} target={<ToolForm tool={tool} />} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
