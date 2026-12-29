import { Action, ActionPanel, Icon, Image, Keyboard, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState } from "react";

import {
  apiUrl,
  authHeaders,
  insecureUrlError,
  type InventoryItem,
  type ListEnvelope,
  parseResponse,
  webUrl,
} from "./lib/api";
import { ErrorEmptyView, reportError } from "./lib/errors";
import { formatCents, formatDate, formatMoney, statusColor, titleCase, toNumber } from "./lib/format";

const PAGE_SIZE = 50;
const STATUSES = [
  { value: "", title: "All Statuses" },
  { value: "active", title: "Active" },
  { value: "archived", title: "Archived" },
];

function itemUrl(id: string): string {
  return `${webUrl()}/inventory/${id}`;
}

function location(item: InventoryItem): string | null {
  const parts = [item.warehouseLocation, item.storageBin].filter((p): p is string => !!p && p.trim() !== "");
  return parts.length ? parts.join(" · ") : null;
}

export default function SearchInventory() {
  const [searchText, setSearchText] = useState("");
  const [status, setStatus] = useState("");
  const [showDetail, setShowDetail] = useState(true);
  // An unusable Crossly URL preference: nothing is requested and the view says so.
  const urlError = insecureUrlError();

  const { data, isLoading, error, pagination, revalidate } = useFetch<
    ListEnvelope<InventoryItem>,
    undefined,
    InventoryItem[]
  >(
    (options: { page: number }) =>
      apiUrl("/inventory", {
        page: options.page + 1,
        limit: PAGE_SIZE,
        search: searchText.trim() || undefined,
        status: status || undefined,
      }),
    {
      headers: authHeaders(),
      parseResponse: parseResponse<ListEnvelope<InventoryItem>>,
      mapResult: (result: ListEnvelope<InventoryItem>) => ({
        data: result.data,
        hasMore:
          result.pagination?.totalPages !== undefined
            ? result.pagination.page < result.pagination.totalPages
            : result.data.length === PAGE_SIZE,
      }),
      execute: !urlError,
      keepPreviousData: true,
      onError: (e) => reportError(e, "Couldn't load inventory"),
    },
  );
  const items = (!urlError && data) || [];
  const failure = urlError ?? error;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && items.length > 0}
      filtering={false}
      throttle
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search inventory by title, brand or SKU"
      pagination={pagination}
      searchBarAccessory={
        <List.Dropdown tooltip="Status" storeValue onChange={setStatus}>
          {STATUSES.map((s) => (
            <List.Dropdown.Item key={s.value || "all"} value={s.value} title={s.title} />
          ))}
        </List.Dropdown>
      }
    >
      {failure && items.length === 0 ? (
        <ErrorEmptyView error={failure} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Box}
          title={searchText ? "No Matching Items" : "No Inventory Yet"}
          description={searchText ? "Try another title, brand or SKU." : "Items you add on Crossly show up here."}
        />
      )}
      {items.map((item) => {
        const loc = location(item);
        const cost = item.costBasisCents;
        const price = toNumber(item.originalPrice);
        return (
          <List.Item
            key={item.id}
            title={item.defaultTitle || "Untitled item"}
            subtitle={showDetail ? undefined : (item.sku ?? undefined)}
            icon={item.images?.[0] ? { source: item.images[0], mask: Image.Mask.RoundedRectangle } : Icon.Box}
            accessories={
              showDetail
                ? [{ text: `×${item.quantityAvailable}`, tooltip: "Available" }]
                : [
                    ...(loc ? [{ icon: Icon.Pin, text: loc, tooltip: "Location" }] : []),
                    { text: `×${item.quantityAvailable}`, tooltip: "Available" },
                  ]
            }
            detail={
              <List.Item.Detail
                markdown={item.images?.[0] ? `![](${encodeURI(item.images[0])}?raycast-height=200)` : undefined}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Title" text={item.defaultTitle} />
                    {item.sku ? <List.Item.Detail.Metadata.Label title="SKU" text={item.sku} /> : null}
                    <List.Item.Detail.Metadata.TagList title="Status">
                      <List.Item.Detail.Metadata.TagList.Item
                        text={titleCase(item.status)}
                        color={statusColor(item.status)}
                      />
                    </List.Item.Detail.Metadata.TagList>
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label title="Available" text={String(item.quantityAvailable)} />
                    <List.Item.Detail.Metadata.Label title="On Hand" text={String(item.quantity)} />
                    {item.quantityReserved > 0 ? (
                      <List.Item.Detail.Metadata.Label title="Reserved" text={String(item.quantityReserved)} />
                    ) : null}
                    <List.Item.Detail.Metadata.Label title="Sold" text={String(item.quantitySold)} />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label title="Unit Cost" text={formatCents(cost)} />
                    {price !== null ? (
                      <List.Item.Detail.Metadata.Label title="Price" text={formatMoney(price)} />
                    ) : null}
                    <List.Item.Detail.Metadata.Label title="Location" text={loc ?? "—"} />
                    {item.storageNote ? (
                      <List.Item.Detail.Metadata.Label title="Storage Note" text={item.storageNote} />
                    ) : null}
                    <List.Item.Detail.Metadata.Separator />
                    {item.brand ? <List.Item.Detail.Metadata.Label title="Brand" text={item.brand} /> : null}
                    {item.size ? <List.Item.Detail.Metadata.Label title="Size" text={item.size} /> : null}
                    {item.condition ? (
                      <List.Item.Detail.Metadata.Label title="Condition" text={titleCase(item.condition)} />
                    ) : null}
                    {item.category?.main ? (
                      <List.Item.Detail.Metadata.Label
                        title="Category"
                        text={[item.category.main, item.category.sub].filter(Boolean).join(" › ")}
                      />
                    ) : null}
                    {item.labels?.length ? (
                      <List.Item.Detail.Metadata.TagList title="Labels">
                        {item.labels.map((l) => (
                          <List.Item.Detail.Metadata.TagList.Item key={l} text={l} />
                        ))}
                      </List.Item.Detail.Metadata.TagList>
                    ) : null}
                    <List.Item.Detail.Metadata.Label title="Added" text={formatDate(item.createdAt)} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser title="Open in Crossly" url={itemUrl(item.id)} />
                  <Action
                    title={showDetail ? "Hide Details" : "Show Details"}
                    icon={Icon.Sidebar}
                    shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
                    onAction={() => setShowDetail((v) => !v)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  {item.sku ? (
                    <Action.CopyToClipboard
                      title="Copy SKU"
                      content={item.sku}
                      shortcut={Keyboard.Shortcut.Common.CopyName}
                    />
                  ) : null}
                  <Action.CopyToClipboard title="Copy Title" content={item.defaultTitle} />
                  {loc ? <Action.CopyToClipboard title="Copy Location" content={loc} /> : null}
                  <Action.CopyToClipboard
                    title="Copy Crossly Link"
                    content={itemUrl(item.id)}
                    shortcut={Keyboard.Shortcut.Common.CopyDeeplink}
                  />
                </ActionPanel.Section>
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
