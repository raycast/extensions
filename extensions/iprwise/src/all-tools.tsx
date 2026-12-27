import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { TOOLS } from "./lib/client";
import { ToolForm } from "./lib/tool-form";

export default function Command() {
  const section = (title: string, open: boolean) => (
    <List.Section title={title}>
      {TOOLS.filter((tool) => tool.open === open).map(({ name, title, summary, description }) => (
        <List.Item
          key={name}
          icon={open ? Icon.MagnifyingGlass : Icon.Key}
          title={title}
          subtitle={summary}
          keywords={[...new Set(`${summary} ${description}`.match(/[\p{L}\d]+/gu) ?? [])]}
          actions={
            <ActionPanel>
              <Action.Push title="Open Form" icon={Icon.ArrowRight} target={<ToolForm name={name} all />} />
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
  return (
    <List searchBarPlaceholder="Search by office, right or task">
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No tool found"
        description="Try another word, for example renewal or patent."
      />
      {section("No account needed", true)}
      {section("With an API key", false)}
    </List>
  );
}
