import { Action, ActionPanel, Alert, Color, Icon, Image, List, confirmAlert, showToast, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { getOrder, listOrders, orderDetailsPath, orderSummaryPath, ORDERS_PER_PAGE, searchOrders } from "./amazon";
import { deliveryState, findOrderId, type DeliveryState, type Order } from "./parsers";
import { ProductView } from "./product-view";
import { storeUrl, type Store } from "./stores";
import {
  AddToCartActions,
  InvoiceActions,
  OpenInSafari,
  ProblemView,
  StoreSubmenu,
  isBlocking,
  reportStale,
  useInvoices,
  useStore,
} from "./ui";

const STATE_ICON: Record<DeliveryState, Image.ImageLike> = {
  transit: { source: Icon.Airplane, tintColor: Color.Blue },
  delivered: { source: Icon.CheckCircle, tintColor: Color.Green },
  problem: { source: Icon.ExclamationMark, tintColor: Color.Orange },
};

const THIS_YEAR = new Date().getFullYear();
const PERIODS = [
  { value: "last30", title: "Last 30 Days" },
  { value: "months-3", title: "Last 3 Months" },
  ...Array.from({ length: 20 }, (_, i) => ({ value: `year-${THIS_YEAR - i}`, title: String(THIS_YEAR - i) })),
];

/** Lists orders. In invoice mode, Return downloads the PDF directly. */
export function OrderList({ invoiceMode = false }: { invoiceMode?: boolean }) {
  const [store, setStore] = useStore();
  const [period, setPeriod] = useState("months-3");
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState("");
  const typedId = findOrderId(text);
  const { filesOf, download } = useInvoices();

  const { data, error, isLoading, pagination, revalidate } = useCachedPromise(
    (s: Store, p: string, query: string) =>
      async ({ page }: { page: number }) => {
        if (query) return { data: await searchOrders(s, query), hasMore: false };
        const orders = await listOrders(s, p, page);
        return { data: orders, hasMore: orders.length >= ORDERS_PER_PAGE };
      },
    [store, period, submitted],
    { onError: reportStale },
  );

  const blocked = error && (isBlocking(error) || !data?.length);
  const all = blocked ? [] : [...new Map((data ?? []).map((o) => [o.id, o])).values()];
  const words = submitted === text.trim() ? [] : text.toLowerCase().split(/\s+/).filter(Boolean);
  const orders = all.filter((o) => {
    const haystack = [o.id, o.date, o.total, o.status, ...o.items.map((i) => i.title)].join(" ").toLowerCase();
    return words.every((w) => haystack.includes(w));
  });

  const moving = orders.filter((o) => ["transit", "problem"].includes(deliveryState(o.status) ?? ""));
  const sections =
    invoiceMode || text.trim() || moving.length === 0
      ? [{ title: "Orders", orders }]
      : [
          { title: "On the Way", orders: moving },
          { title: "Other Orders", orders: orders.filter((o) => !moving.includes(o)) },
        ];

  const common = (
    <ActionPanel.Section>
      <StoreSubmenu store={store} onChange={setStore} />
      <Action
        title="Reload"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel.Section>
  );

  const open = orders.filter((o) => filesOf(o.id).length === 0);
  const downloadAll = async () => {
    if (open.length === 0) {
      await showToast({ title: "All Listed Invoices Are Already Downloaded" });
      return;
    }
    const confirmed = await confirmAlert({
      title: `Download invoices for ${open.length} orders?`,
      message: "This covers listed orders without a downloaded invoice. Scroll down first to include older orders.",
      icon: Icon.Download,
      primaryAction: { title: "Download", style: Alert.ActionStyle.Default },
    });
    if (confirmed) await download(store, open);
  };

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      filtering={false}
      searchText={text}
      onSearchTextChange={(value) => {
        setText(value);
        if (!value.trim()) setSubmitted("");
      }}
      searchBarPlaceholder={`Filter orders on amazon.${store.id} or enter an order number`}
      searchBarAccessory={
        <List.Dropdown tooltip="Period" value={period} onChange={setPeriod}>
          {PERIODS.map((p) => (
            <List.Dropdown.Item key={p.value} value={p.value} title={p.title} />
          ))}
        </List.Dropdown>
      }
    >
      {blocked && !typedId ? (
        <ProblemView error={error} store={store} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          title={isLoading ? "Loading orders…" : submitted ? "No matching orders" : "No orders in this period"}
          description={isLoading ? undefined : "Choose another period, or press ⌘K to switch stores"}
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      )}
      {sections.map((section) => (
        <List.Section key={section.title} title={section.title}>
          {section.orders.map((order) => (
            <OrderItemRow
              key={order.id}
              order={order}
              store={store}
              invoiceMode={invoiceMode}
              extra={
                <>
                  <Action
                    title="Download All Listed Invoices"
                    icon={Icon.Download}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                    onAction={downloadAll}
                  />
                  {common}
                </>
              }
            />
          ))}
        </List.Section>
      ))}
      {typedId && !all.some((o) => o.id === typedId) ? (
        <List.Item
          title={`Order ${typedId}`}
          subtitle="open directly"
          icon={Icon.Hashtag}
          actions={
            <ActionPanel>
              <PrimaryOrderActions order={{ id: typedId }} store={store} invoiceMode={invoiceMode} />
              {common}
            </ActionPanel>
          }
        />
      ) : (
        text.trim() &&
        submitted !== text.trim() && (
          <List.Item
            title={`Search all orders for “${text.trim()}”`}
            icon={Icon.MagnifyingGlass}
            actions={
              <ActionPanel>
                <Action
                  title="Search on Amazon"
                  icon={Icon.MagnifyingGlass}
                  onAction={() => setSubmitted(text.trim())}
                />
                {common}
              </ActionPanel>
            }
          />
        )
      )}
    </List>
  );
}

function PrimaryOrderActions(props: {
  order: { id: string; invoiceUrls?: string[] };
  store: Store;
  invoiceMode: boolean;
}) {
  const { order, store, invoiceMode } = props;
  const details = (
    <Action.Push
      key="details"
      title="View Order"
      icon={Icon.Eye}
      target={<OrderView store={store} orderId={order.id} />}
    />
  );
  const invoice = (
    <InvoiceActions key="invoice" store={store} order={{ id: order.id, invoiceUrls: order.invoiceUrls ?? [] }} />
  );
  return <>{invoiceMode ? [invoice, details] : [details, invoice]}</>;
}

function OrderLinks({ order, store }: { order: Order; store: Store }) {
  return (
    <>
      <OpenInSafari url={storeUrl(store, orderDetailsPath(order.id))} />
      {order.trackingUrl && (
        <Action.Open
          title="Track Package"
          icon={Icon.Map}
          target={storeUrl(store, order.trackingUrl)}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          application="com.apple.Safari"
        />
      )}
      {order.returnUrl && <OpenInSafari title="Start Return in Safari" url={storeUrl(store, order.returnUrl)} />}
      <OpenInSafari title="Open Printable Summary" url={storeUrl(store, orderSummaryPath(order.id))} />
      <Action.CopyToClipboard title="Copy Order Number" content={order.id} shortcut={Keyboard.Shortcut.Common.Pin} />
    </>
  );
}

function OrderItemRow(props: { order: Order; store: Store; invoiceMode: boolean; extra: React.ReactNode }) {
  const { order, store, invoiceMode, extra } = props;
  const [first, ...rest] = order.items;
  const { filesOf } = useInvoices();
  const state = deliveryState(order.status);
  return (
    <List.Item
      title={first ? `${first.title}${rest.length > 0 ? ` +${rest.length}` : ""}` : order.id}
      icon={first?.image ?? Icon.Box}
      accessories={[
        ...(filesOf(order.id).length > 0 ? [{ icon: Icon.Document, tooltip: "Invoice downloaded" }] : []),
        ...(order.status && !invoiceMode ? [{ text: order.status, icon: state && STATE_ICON[state] }] : []),
        ...(order.date ? [{ text: order.date, icon: Icon.Calendar, tooltip: order.id }] : []),
        ...(order.total ? [{ tag: order.total }] : []),
      ]}
      actions={
        <ActionPanel>
          <PrimaryOrderActions order={order} store={store} invoiceMode={invoiceMode} />
          {first?.asin && rest.length === 0 && <AddToCartActions store={store} asin={first.asin} />}
          <OrderLinks order={order} store={store} />
          {extra}
        </ActionPanel>
      }
    />
  );
}

export function OrderView({ store, orderId }: { store: Store; orderId: string }) {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (s: Store, id: string) => getOrder(s, id),
    [store, orderId],
    { onError: reportStale },
  );
  const blocked = error && (isBlocking(error) || !data);
  const order: Order = data ?? { id: orderId, items: [], invoiceUrls: [] };
  const orderActions = (
    <>
      <InvoiceActions store={store} order={order} />
      <OrderLinks order={order} store={store} />
    </>
  );
  return (
    <List isLoading={isLoading} navigationTitle={`Order ${orderId}`} searchBarPlaceholder="Filter items">
      {blocked ? (
        <ProblemView error={error} store={store} onRetry={revalidate} />
      ) : (
        <List.EmptyView title={isLoading ? "Loading order…" : "No items found"} />
      )}
      {data && !blocked && (
        <>
          <List.Section title="Order">
            <List.Item
              title={orderId}
              subtitle={data.status}
              icon={Icon.Receipt}
              accessories={[
                ...(data.date ? [{ text: data.date, icon: Icon.Calendar }] : []),
                ...(data.total ? [{ tag: data.total }] : []),
              ]}
              actions={<ActionPanel>{orderActions}</ActionPanel>}
            />
          </List.Section>
          <List.Section title="Items">
            {data.items.map((item, index) => (
              <List.Item
                key={`${item.asin}-${index}`}
                title={item.title}
                icon={item.image ?? Icon.Box}
                actions={
                  <ActionPanel>
                    {item.asin && (
                      <>
                        <Action.Push
                          title="View Product"
                          icon={Icon.Eye}
                          target={<ProductView store={store} asin={item.asin} title={item.title} />}
                        />
                        <AddToCartActions store={store} asin={item.asin} />
                      </>
                    )}
                    {orderActions}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
