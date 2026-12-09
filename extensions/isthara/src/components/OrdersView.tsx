import { Action, ActionPanel, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { getOrders } from "../lib/api";
import { openCommand, showError } from "../lib/errors";
import { plural, rupees } from "../lib/format";
import { orderAgain } from "../lib/order";
import {
  ParsedOrder,
  STATE_COLOR,
  STATE_LABEL,
  formatPlaced,
  orderTypeLabel,
  parseOrder,
  stateIcon,
} from "../lib/orders";
import { LogOutAction, useAuth } from "./Authenticated";
import { CartView } from "./CartView";

const PAGE_SIZE = 20;

/** "Today", "Yesterday", "This Week", then one section per month: "November 2026". */
function dayGroup(d: Date | undefined, now = new Date()): string {
  if (!d) return "Older";
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  if (t >= start) return "Today";
  if (t >= start - 86_400_000) return "Yesterday";
  if (t >= start - 6 * 86_400_000) return "This Week";
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** `navigationTitle` only where My Orders is pushed: at the root of the command, Raycast shows its title. */
export function OrdersView({ navigationTitle }: { navigationTitle?: string }) {
  const { session } = useAuth();
  const [showingDetail, setShowingDetail] = useCachedState("ordersShowingDetail", true);
  // Older orders load page by page as you scroll, like Raycast's own long lists.
  const orders = usePromise(
    () => async (options: { page: number }) => {
      const page = (await getOrders(session.token, session.userId, options.page, PAGE_SIZE)).map(parseOrder);
      return { data: page, hasMore: page.length === PAGE_SIZE };
    },
    [],
    {
      onError: async (e) => {
        await showError("Couldn't load your orders", e);
      },
    },
  );

  const groups = new Map<string, ParsedOrder[]>();
  for (const o of orders.data ?? []) {
    const g = dayGroup(o.placed);
    groups.set(g, [...(groups.get(g) ?? []), o]);
  }
  const detailShown = showingDetail && (orders.data ?? []).length > 0;

  return (
    <List
      isLoading={orders.isLoading}
      isShowingDetail={detailShown}
      pagination={orders.pagination}
      navigationTitle={navigationTitle}
      searchBarPlaceholder="Search by item, restaurant or order number"
    >
      <List.EmptyView
        icon={orders.error ? Icon.Wifi : Icon.Receipt}
        title={orders.error ? "Couldn't Load Your Orders" : "No Orders"}
        description={orders.error?.message}
        actions={
          <ActionPanel>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={orders.revalidate}
            />
            {orders.error ? null : (
              <Action title="Order Food" icon={Icon.MagnifyingGlass} onAction={() => openCommand("order-food")} />
            )}
            <Action.Push
              title="View Cart"
              icon={Icon.Cart}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
              target={<CartView navigationTitle="Cart" />}
            />
            <ActionPanel.Section>
              <LogOutAction />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
      {[...groups.entries()].map(([group, list]) => (
        <List.Section key={group} title={group}>
          {list.map((o) => (
            <OrderRow
              key={o.id || o.number}
              order={o}
              showingDetail={detailShown}
              onToggleDetail={() => setShowingDetail((s) => !s)}
              onRefresh={orders.revalidate}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

type RowProps = { order: ParsedOrder; showingDetail: boolean; onToggleDetail: () => void; onRefresh: () => void };

function OrderRow({ order: o, showingDetail, onToggleDetail, onRefresh }: RowProps) {
  const { session } = useAuth();
  const { push } = useNavigation();
  const restaurants = o.vendors.map((v) => v.name);
  const title =
    restaurants.length > 1 ? `${restaurants[0]} + ${restaurants.length - 1} more` : (restaurants[0] ?? "Order");
  const multi = o.vendors.length > 1;
  const count = o.vendors.reduce((n, v) => n + v.items.reduce((m, i) => m + i.qty, 0), 0);
  const viewCart = () => push(<CartView navigationTitle="Cart" />);

  const markdown = [
    ...o.vendors.map((v) =>
      [
        `### ${v.name}${multi ? ` · ${STATE_LABEL[v.state]}` : ""}`,
        "| Qty | Item | Price |",
        "|--:|:--|--:|",
        ...v.items.map((i) => `| ${i.qty} | ${i.name} | ${rupees(i.price)} |`),
      ].join("\n"),
    ),
    `**Total ${rupees(o.total)}**`,
  ].join("\n\n");

  return (
    <List.Item
      icon={{ value: stateIcon(o.state), tooltip: STATE_LABEL[o.state] }}
      title={title}
      keywords={[o.number, ...restaurants, ...o.vendors.flatMap((v) => v.items.map((i) => i.name))]}
      accessories={
        showingDetail
          ? undefined
          : [
              { text: `${plural(count, "item")} · ${rupees(o.total)}` },
              ...(o.placed ? [{ date: o.placed, tooltip: formatPlaced(o.placed) }] : []),
            ]
      }
      detail={
        <List.Item.Detail
          markdown={markdown}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.TagList title="Status">
                <List.Item.Detail.Metadata.TagList.Item text={STATE_LABEL[o.state]} color={STATE_COLOR[o.state]} />
              </List.Item.Detail.Metadata.TagList>
              <List.Item.Detail.Metadata.Label title="Order Number" text={`#${o.number}`} />
              <List.Item.Detail.Metadata.Label title="Total" text={rupees(o.total)} />
              <List.Item.Detail.Metadata.Separator />
              {o.placed ? <List.Item.Detail.Metadata.Label title="Placed" text={formatPlaced(o.placed)} /> : null}
              {o.foodCourt ? <List.Item.Detail.Metadata.Label title="Food Court" text={o.foodCourt} /> : null}
              {o.type ? <List.Item.Detail.Metadata.Label title="Order Type" text={orderTypeLabel(o.type)} /> : null}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel title={`#${o.number}`}>
          <ActionPanel.Section>
            <Action title="Order Again" icon={Icon.RotateClockwise} onAction={() => orderAgain(session, o, viewCart)} />
            <Action.Push
              title="View Cart"
              icon={Icon.Cart}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
              target={<CartView navigationTitle="Cart" />}
            />
            <Action
              title={showingDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
              onAction={onToggleDetail}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Order Number"
              content={o.number}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <LogOutAction />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
