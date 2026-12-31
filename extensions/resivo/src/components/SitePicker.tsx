import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { ResivoSite } from "../types/ResivoSite";

type SitePickerProps = {
  sites: ResivoSite[];
  onSelect: (siteId: string) => void;
};

export const SitePicker = ({ sites, onSelect }: SitePickerProps) => (
  <List.Section title="Select a Site">
    {sites.map((site) => (
      <List.Item
        key={site.id}
        icon={Icon.Building}
        title={site.displayName}
        actions={
          <ActionPanel>
            <Action title="Select Site" icon={Icon.CheckCircle} onAction={() => onSelect(site.id)} />
          </ActionPanel>
        }
      />
    ))}
  </List.Section>
);
