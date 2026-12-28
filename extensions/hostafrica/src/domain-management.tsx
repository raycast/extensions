import { DomainsApi } from "@hostafrica/ha-sdk-typescript";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { CONFIG, OpenInHostAfrica } from "./hostafrica";

export default function DomainManagement() {
  const { isLoading, data: domains } = useCachedPromise(async () => {
    const api = new DomainsApi(CONFIG);
    const res = await api.listDomains();
    return res.data.domains;
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search for a domain">
      {!isLoading && !domains?.length ? (
        <List.EmptyView
          icon={Icon.Globe}
          title="You don't have any domains registered yet."
          description="Search and add a domain to get started."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url="https://panel.hostafrica.com/domains" />
            </ActionPanel>
          }
        />
      ) : (
        domains?.map((domain) => (
          <List.Item
            key={domain.domainId}
            icon={getFavicon(`https://${domain.domain}`)}
            title={domain.domain}
            accessories={[
              {
                tag: {
                  value: domain.status,
                  color:
                    domain.status === "Pending" ? Color.Orange : domain.status === "Active" ? Color.Green : undefined,
                },
              },
            ]}
            actions={
              <ActionPanel>
                <OpenInHostAfrica route={`domains/${domain.domainId}`} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
