import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getPlatform } from "./lib/api";
import { itemImageSource } from "./lib/images";
import {
  fetchMarketTopOrders,
  formatOrderStatus,
  marketDisplayName,
  marketItemAccessories,
  marketItemSubtitle,
  marketItemUrl,
  marketWhisperMessage,
} from "./lib/market";
import type { MarketItem, MarketOrder } from "./types";

function orderAccessories(order: MarketOrder) {
  return [
    ...(typeof order.rank === "number" ? [{ text: `R${order.rank}` }] : []),
    ...(typeof order.charges === "number" ? [{ text: `${order.charges} ch` }] : []),
    ...(order.subtype ? [{ text: order.subtype }] : []),
    { text: `×${order.quantity}` },
    {
      tag: {
        value: formatOrderStatus(order.user.status),
        color:
          order.user.status === "ingame"
            ? Color.Green
            : order.user.status === "online"
              ? Color.Blue
              : Color.SecondaryText,
      },
    },
    ...(typeof order.user.reputation === "number" ? [{ text: `Rep ${order.user.reputation}` }] : []),
  ];
}

function OrderListItem({ item, order }: { item: MarketItem; order: MarketOrder }) {
  const url = marketItemUrl(item.slug);
  const whisper = marketWhisperMessage(item.name, order);

  return (
    <List.Item
      title={`${order.platinum}p`}
      subtitle={order.user.ingameName}
      icon={order.type === "sell" ? Icon.ArrowUp : Icon.ArrowDown}
      accessories={orderAccessories(order)}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Whisper" content={whisper} />
          <Action.CopyToClipboard title="Copy Price" content={String(order.platinum)} />
          <Action.CopyToClipboard title="Copy Seller Name" content={order.user.ingameName} />
          <Action.OpenInBrowser title="Open on Warframe.market" url={url} />
        </ActionPanel>
      }
    />
  );
}

export function MarketOrders({ item }: { item: MarketItem }) {
  const platform = getPlatform();
  const { isLoading, data, error, revalidate } = useCachedPromise(fetchMarketTopOrders, [item.slug, platform], {
    keepPreviousData: true,
  });

  const url = marketItemUrl(item.slug);
  const displayName = marketDisplayName(item.name);
  const isBlueprint = displayName !== item.name.trim();
  const sell = data?.sell ?? [];
  const buy = data?.buy ?? [];
  const lowestSell = sell[0]?.platinum;
  const highestBuy = buy[0]?.platinum;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={displayName}
      searchBarPlaceholder="Filter orders…"
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open on Warframe.market" url={url} />
          <Action title="Refresh Orders" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <List.EmptyView icon={Icon.Warning} title="Couldn't load orders" description={error.message} />
      ) : !isLoading && sell.length === 0 && buy.length === 0 ? (
        <List.EmptyView
          icon={Icon.Coin}
          title="No online orders"
          description="No top buy or sell orders from online users right now."
        />
      ) : (
        <>
          <List.Item
            title={displayName}
            subtitle={marketItemSubtitle(item)}
            icon={itemImageSource(item)}
            accessories={[
              ...(typeof lowestSell === "number" ? [{ tag: { value: `Sell ${lowestSell}p`, color: "#C9A227" } }] : []),
              ...(typeof highestBuy === "number" ? [{ tag: { value: `Buy ${highestBuy}p`, color: "#4EA8DE" } }] : []),
              ...(isBlueprint ? [{ tag: { value: "Blueprint", color: "#8E8E93" } }] : []),
              ...marketItemAccessories(item),
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open on Warframe.market" url={url} />
                <Action title="Refresh Orders" icon={Icon.ArrowClockwise} onAction={revalidate} />
                <Action.CopyToClipboard title="Copy Name" content={item.name} />
                <Action.CopyToClipboard title="Copy Market URL" content={url} />
              </ActionPanel>
            }
          />
          {sell.length > 0 ? (
            <List.Section title="Sell orders" subtitle={`${sell.length} online · lowest first`}>
              {sell.map((order) => (
                <OrderListItem key={order.id} item={item} order={order} />
              ))}
            </List.Section>
          ) : null}
          {buy.length > 0 ? (
            <List.Section title="Buy orders" subtitle={`${buy.length} online · highest first`}>
              {buy.map((order) => (
                <OrderListItem key={order.id} item={item} order={order} />
              ))}
            </List.Section>
          ) : null}
        </>
      )}
    </List>
  );
}
