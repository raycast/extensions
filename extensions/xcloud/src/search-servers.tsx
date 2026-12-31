import { Icon, List } from "@raycast/api";
import { useState } from "react";
import { ListEmpty } from "./components/list-empty";
import { ServerActions } from "./components/server-actions";
import { api } from "./lib/api";
import { serverColor, serverStatus } from "./lib/format";
import { usePagedList } from "./lib/hooks";

export default function SearchServers() {
  const [search, setSearch] = useState("");
  const { data, isLoading, error, pagination, revalidate, team } = usePagedList("servers", [search], (page) =>
    api.servers({ search, page }),
  );

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      filtering={false}
      throttle
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search by name or IP address"
    >
      <ListEmpty
        error={error}
        isLoading={isLoading}
        title="No Servers Found"
        description={search ? "Try another name or IP address" : "This team has no servers yet"}
      />
      <List.Section title={team?.name}>
        {data?.map((server) => {
          const status = serverStatus(server);
          const color = serverColor(server);
          return (
            <List.Item
              key={server.uuid}
              icon={{ value: { source: Icon.HardDrive, tintColor: color }, tooltip: status }}
              title={server.name}
              subtitle={server.ip_address ?? server.ipv6_address ?? undefined}
              accessories={[
                ...(status === "Connected" ? [] : [{ tag: { value: status, color } }]),
                ...(server.provider ? [{ text: server.provider }] : []),
                ...(server.total_site === undefined
                  ? []
                  : [{ icon: Icon.Globe, text: String(server.total_site), tooltip: "Sites" }]),
              ]}
              actions={<ServerActions server={server} onRefresh={revalidate} />}
            />
          );
        })}
      </List.Section>
    </List>
  );
}
