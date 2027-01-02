import { Icon, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { api } from "../lib/api";
import { siteStatus, siteType } from "../lib/format";
import { usePagedList } from "../lib/hooks";
import { ListEmpty } from "./list-empty";
import { SiteActions } from "./site-actions";

const TYPES = ["wordpress", "laravel", "custom-php", "nodejs", "oneclick"];

export function SiteList({ server }: { server?: { uuid: string; name: string } }) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const { push } = useNavigation();
  const { data, isLoading, error, pagination, revalidate, team } = usePagedList(
    "sites",
    [search, type, server?.uuid ?? ""],
    (page) => api.sites({ search, type, server_uuid: server?.uuid, page }),
  );

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      filtering={false}
      throttle
      onSearchTextChange={setSearch}
      navigationTitle={server && `Sites on ${server.name}`}
      searchBarPlaceholder="Search by domain or title"
      searchBarAccessory={
        <List.Dropdown tooltip="Site Type" onChange={setType}>
          <List.Dropdown.Item title="All Types" value="" />
          {TYPES.map((value) => (
            <List.Dropdown.Item key={value} title={siteType(value)} value={value} />
          ))}
        </List.Dropdown>
      }
    >
      <ListEmpty
        error={error}
        isLoading={isLoading}
        title="No Sites Found"
        description={search ? "Try another domain or title" : "This team has no sites here yet"}
      />
      <List.Section title={server ? undefined : team?.name}>
        {data?.map((site) => {
          const status = siteStatus(site);
          return (
            <List.Item
              key={site.uuid}
              icon={{ value: { source: Icon.Globe, tintColor: status.color }, tooltip: status.text }}
              title={site.domain_name || site.name}
              subtitle={siteType(site.type)}
              accessories={[
                ...(status.text === "Live" ? [] : [{ tag: { value: status.text, color: status.color } }]),
                ...(site.environment === "staging" ? [{ tag: "Staging" }] : []),
                ...(site.is_git ? [{ icon: Icon.Code, tooltip: "Deployed from Git" }] : []),
                ...(site.php_version ? [{ text: `PHP ${site.php_version}` }] : []),
                ...(site.server && !server
                  ? [{ icon: Icon.HardDrive, text: site.server.name, tooltip: "Server" }]
                  : []),
              ]}
              actions={<SiteActions site={site} onRefresh={revalidate} push={push} />}
            />
          );
        })}
      </List.Section>
    </List>
  );
}
