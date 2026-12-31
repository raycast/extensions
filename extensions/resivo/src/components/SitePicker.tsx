import { Action, ActionPanel, clearSearchBar, Icon, List } from "@raycast/api";
import { ResivoSite } from "../types/ResivoSite";

type SitePickerProps = {
  sites: ResivoSite[];
  onSelect: (siteId: string) => void;
};

export const SitePicker = ({ sites, onSelect }: SitePickerProps) => {
  const select = async (site: ResivoSite) => {
    // The doors show up in the same list, the search text for the site would hide them.
    await clearSearchBar();
    onSelect(site.id);
  };

  return (
    <List.Section title="Select a Site">
      {sites.map((site) => (
        <List.Item
          key={site.id}
          icon={Icon.Building}
          title={site.displayName}
          actions={
            <ActionPanel>
              <Action title="Select Site" icon={Icon.CheckCircle} onAction={() => select(site)} />
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
};
