import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { cdnImageUrl, itemImageSource } from "./lib/images";
import {
  marketDisplayName,
  marketItemAccessories,
  marketItemSubtitle,
  marketItemUrl,
  searchMarketItems,
} from "./lib/market";
import { MarketOrders } from "./market-orders";
import type { MarketItem } from "./types";

function MarketListItem({ item }: { item: MarketItem }) {
  const imageUrl = cdnImageUrl(item.imageName);
  const url = marketItemUrl(item.slug);
  const title = marketDisplayName(item.name);
  const isBlueprint = title !== item.name.trim();

  return (
    <List.Item
      title={title}
      subtitle={marketItemSubtitle(item)}
      icon={itemImageSource(item)}
      accessories={[
        ...(isBlueprint ? [{ tag: { value: "Blueprint", color: "#8E8E93" } }] : []),
        ...marketItemAccessories(item),
      ]}
      actions={
        <ActionPanel>
          <Action.Push title="Show Orders" icon={Icon.List} target={<MarketOrders item={item} />} />
          <Action.OpenInBrowser title="Open on Warframe.market" url={url} />
          <Action.CopyToClipboard title="Copy Name" content={item.name} />
          <Action.CopyToClipboard title="Copy Slug" content={item.slug} />
          <Action.CopyToClipboard title="Copy Market URL" content={url} />
          {imageUrl ? <Action.OpenInBrowser title="Open Image" url={imageUrl} /> : null}
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const query = searchText.trim();
  const { isLoading, data, error } = useCachedPromise(searchMarketItems, [query], {
    execute: query.length >= 2,
    keepPreviousData: true,
  });

  const items = query.length >= 2 ? (data ?? []) : [];

  return (
    <List
      isLoading={isLoading && query.length >= 2}
      searchBarPlaceholder="Search warframe.market items…"
      onSearchTextChange={setSearchText}
      throttle
      filtering={false}
    >
      {error ? (
        <List.EmptyView icon={Icon.Warning} title="Couldn't load market items" description={error.message} />
      ) : query.length < 2 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search warframe.market"
          description="Type at least 2 characters to search tradable items."
        />
      ) : items.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No items found"
          description={`Nothing matched “${query}”.`}
        />
      ) : (
        items.map((item) => <MarketListItem key={item.id} item={item} />)
      )}
    </List>
  );
}
