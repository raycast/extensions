import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState } from "react";
import {
  Customer,
  ListResponse,
  authHeaders,
  customerName,
  formatAddress,
  listUrl,
  mapList,
  parseResponse,
  statusLabel,
} from "./lib/smarfle";
import { CustomerActions, ErrorView, shortcut } from "./lib/views";

const STATUS_COLORS: Record<string, Color> = {
  lead: Color.Purple,
  active: Color.Green,
  inactive: Color.SecondaryText,
  archived: Color.SecondaryText,
  blocked: Color.Red,
};

export default function Command() {
  const [query, setQuery] = useState("");
  const [showingDetail, setShowingDetail] = useState(true);
  const { isLoading, data, pagination, error, revalidate } = useFetch(
    listUrl("/customers", { q: query.trim() || undefined }),
    {
      headers: authHeaders(),
      parseResponse,
      mapResult: (r: ListResponse<Customer>) => mapList(r),
      keepPreviousData: true,
      initialData: [] as Customer[],
    },
  );

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      onSearchTextChange={setQuery}
      throttle
      isShowingDetail={showingDetail && !error && data.length > 0}
      searchBarPlaceholder="Search customers by name, phone or email"
    >
      {error ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        !isLoading && <List.EmptyView icon={Icon.Person} title={query ? "No customers match" : "No customers yet"} />
      )}
      {(error ? [] : data).map((c) => {
        const address = formatAddress(c.address);
        return (
          <List.Item
            key={c.id}
            title={customerName(c)}
            subtitle={showingDetail ? undefined : c.phone || c.email || undefined}
            icon={{ source: Icon.Person, tintColor: STATUS_COLORS[c.status] ?? Color.SecondaryText }}
            accessories={
              showingDetail ? undefined : [{ tag: { value: statusLabel(c.status), color: STATUS_COLORS[c.status] } }]
            }
            detail={
              <List.Item.Detail
                markdown={c.notes ? `**Notes**\n\n${c.notes}` : undefined}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Name" text={customerName(c)} />
                    {c.company_name && <List.Item.Detail.Metadata.Label title="Company" text={c.company_name} />}
                    <List.Item.Detail.Metadata.TagList title="Status">
                      <List.Item.Detail.Metadata.TagList.Item
                        text={statusLabel(c.status)}
                        color={STATUS_COLORS[c.status]}
                      />
                    </List.Item.Detail.Metadata.TagList>
                    <List.Item.Detail.Metadata.Separator />
                    {c.phone && <List.Item.Detail.Metadata.Label title="Phone" text={c.phone} />}
                    {c.email && <List.Item.Detail.Metadata.Label title="Email" text={c.email} />}
                    {address && <List.Item.Detail.Metadata.Label title="Address" text={address} />}
                    {c.tags?.length > 0 && (
                      <List.Item.Detail.Metadata.TagList title="Tags">
                        {c.tags.map((t) => (
                          <List.Item.Detail.Metadata.TagList.Item key={t} text={t} />
                        ))}
                      </List.Item.Detail.Metadata.TagList>
                    )}
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label
                      title="Customer Since"
                      text={new Date(c.created_at).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <CustomerActions customer={c} />
                <ActionPanel.Section>
                  <Action
                    title={showingDetail ? "Hide Details" : "Show Details"}
                    icon={Icon.Sidebar}
                    shortcut={shortcut("d")}
                    onAction={() => setShowingDetail((v) => !v)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
