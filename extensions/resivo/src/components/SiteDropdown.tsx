import { List } from "@raycast/api";
import { ResivoSite } from "../types/ResivoSite";

type SiteDropdownProps = {
  sites: ResivoSite[];
  activeSite: ResivoSite;
  onChange: (siteId: string) => void;
};

export const SiteDropdown = ({ sites, activeSite, onChange }: SiteDropdownProps) => (
  <List.Dropdown tooltip="Select Site" value={activeSite.id} onChange={onChange}>
    {sites.map((site) => (
      <List.Dropdown.Item key={site.id} value={site.id} title={site.displayName} />
    ))}
  </List.Dropdown>
);
